# OSM bake for /journey

`node journey-tools/osm_bake.mjs` writes `public/journey/osm.json` (about 0.5 MB). It reads the raw Overpass responses
cached in `journey-tools/.osm-cache/` (git-ignored by its own `.gitignore`). `--refetch` downloads them again with two
queries over the WGS84 bbox 45.955,7.64 – 46.04,7.815. The full console report is in `.osm-cache/last_report.txt`.

Data © OpenStreetMap contributors, ODbL 1.0. The snapshot is dated 2026-12-13T22:46:50Z, the `timestamp_osm_base` in `meta.queried`.

## Frame
- WGS84 to LV95 uses swisstopo's approximate formulas (about 1 m). LV95 to world is the inverse of route.json's
  `world_to_lv95`: `x = dE·cos(yaw) − dN·sin(yaw)`, `z = −dE·sin(yaw) − dN·cos(yaw)`.
  - Check 1: the summit (2491.76, −11560.46) maps to LV95 2617045.0 / 1091675.0.
  - Check 2: the OSM Matterhorn peak lands at (2490, −11558), about 2.5 m from route.summit.
- Heights reimplement `data.ts` `decodeHeights` and `terrain.ts` `sampleTile` and `heightAt`. Tiles are checked in the
  order near (2 m margin), horn (4 m margin), then far. Pixel size comes from the PNG dimensions.
  - Outside far, the script falls back to `outer`; the runtime returns 0 there instead.
  - heightAt(summit) = 1938.0 (route.json has 1938.44). heightAt(0,0) = 0.76.
- Each `y` in osm.json is the terrain height at that x,z, so the runtime's `heightAt` reproduces it.
  - Lakes are the exception: they carry a water level. It is 0 for Stellisee by definition; the others use the DEM at the centroid.
  - Buildings are the other exception: they carry the lowest corner height.

## Trail
The trail is found with Dijkstra over OSM highway=path, footway, steps, track, pedestrian, residential, service and
unclassified.
- The cost is 3D length multiplied by a factor for each type. Roads cost ×1.3–1.4 and via_ferrata ×3. Members of any
  hiking route relation cost ×0.85.
- Edges already walked by an earlier leg cost ×4, so the route does not double back on itself.
- Waypoints that are areas (lakes, Findeln, Furi, Schwarzsee, Hirli) choose, among nearby candidate nodes, the via
  node that keeps the route through-going. The score adds 0.5 × the distance from the target, so marks stay close to
  what they name.

The legs, in order:
1. Stellisee, starting exactly at route trail point 0.
2. Grindjisee, then Grünsee. Both are snapped to 5-Seenweg (relation 19449262) nodes within 60 m of the lake.
3. Findeln, the place=locality node. There is no place=hamlet "Findeln" in OSM; the hamlets there are Eggen,
   Ze Gassen and Bord.
4. Down into Zermatt, then along all of Bahnhofstrasse from the station to Kirchplatz.
5. Across the Kirch-Brücke, then the west-bank streets to the Matterhorn Express valley station. This matches the
   signed routes "Zermatt Kirche – Talstation Furi" and route 256.
6. Furi, then Schwarzsee.
7. Hirli, on the Hörnliweg (relation 19448668), then up the Hörnli path with its switchbacks to the Hörnlihütte.
8. The Hörnligrat to the summit.

Hut to summit: OSM maps the Hörnligrat as informal paths (sac_scale=difficult_alpine_hiking). These are joined
with 6 straight gap bridges between dead ends of separate pieces. A bridge is allowed only up to 200 m and costs ×4.
The longest bridge is 67 m, so the OSM line is used, not route.json 789..958. Its horizontal distance from the old
trail is at most 55 m, with a mean of 12 m.

| bridge | from (abs m) | to (abs m) | world x,z (from) |
|---|---|---|---|
| 41.0 m | 3288 | 3323 | 2304.4, −10239.7 |
| 64.4 m | 3510 | 3557 | 2417.6, −10553.8 |
| 22.8 m | 3987 | 4002 | 2515.1, −11116.2 (Solvay) |
| 10.2 m | 4007 | 4014 | 2515.5, −11140.2 |
| 66.7 m | 4123 | 4172 | 2539.6, −11245.0 |
| 35.1 m | 4239 | 4265 | 2547.5, −11359.4 |

No other leg needed a bridge.

Simplification: Douglas-Peucker at 0.3 m keeps the vertices. Densification then sets the point spacing: at most 8 m
up to Schwarzsee, and at most 4 m from Schwarzsee to the summit. The result is 4106 points and 22.82 km in 3D.

`trailMarks` gives 3D arc length in m:

| mark | m | abs elev |
|---|---|---|
| stellisee | 0 | 2539 |
| grindjisee | 1907 | 2328 |
| gruensee | 3097 | 2301 |
| findeln | 5859 | 2166 |
| zermattN | 9216 | 1605 |
| church | 9783 | 1616 |
| zermattS | 9787 | 1616 |
| kirchbruecke | 10011 | 1608 |
| matterhornExpressValley | 10685 | 1634 |
| furi | 13012 | 1871 |
| schwarzsee | 16137 | 2581 |
| hirli | 17585 | 2766 |
| hut | 20387 | 3262 |
| summit | 22817 | 4476 |

Notes on the marks:
- `zermattN` is the north end of OSM Bahnhofstrasse at the station.
- `zermattS` is its south end. In OSM, Bahnhofstrasse ends at Kirchplatz beside St. Mauritius, so `church` and
  `zermattS` are only 5 m apart.
- The real walk continues over the Kirchbrücke (an extra mark, `kirchbruecke`) and then south to the valley station.
  For a longer village stretch, use `zermattN` to `matterhornExpressValley`.
- `hirli` sits on the Hörnliweg about 100 m west of the Hirli summit. The path skirts the peak.

Horizontal deviation from the old route.json trail, for each new section:

| section | max | mean |
|---|---|---|
| stellisee → grindjisee | 197 | 79 |
| grindjisee → gruensee | 406 | 189 |
| gruensee → findeln | 425 | 227 |
| findeln → zermattN | 1434 | 975 |
| zermattN → church | 1434 | 1176 |
| church → kirchbruecke | 926 | ~900 |
| kirchbruecke → MX valley | 834 | 658 |
| MX valley → furi | 528 | 137 |
| furi → schwarzsee | 642 | 196 |
| schwarzsee → hirli | 625 | 458 |
| hirli → hut | 708 | 433 |
| hut → summit | 55 | 12 |

The old baked trail skirts Zermatt to the south-west and climbs east of Hirli, so large deviations there are expected.
The town.ts detour is not included in this comparison.

## Verification
Elevations are terrain y + 2537.8.

| feature | world x, z | abs | known | diff |
|---|---|---|---|---|
| Kirche St. Mauritius | 2816, −3231 | 1614 | 1610 | +4 |
| Zermatt station (MGB) | 3236, −2829 | 1606 | 1605 | +1 |
| Matterhorn Express valley | 2536, −3782 | 1634 | 1620 (ele tag) | +14 |
| Matterhorn Express Furi | 1741, −5261 | 1861 | 1864 | −3 |
| Furi hamlet (trail mark) | — | 1871 | 1867 | +4 |
| Matterhorn Express Schwarzsee | 1834, −7333 | 2585 | 2583 | +2 |
| Hotel Schwarzsee | 1690, −7313 | 2582 | 2583 | −1 |
| Schwarzsee (lake level) | — | 2552 | 2552 | 0 |
| Kapelle Maria zum Schnee | 1859, −7537 | 2551 | — | on the lake shore |
| Hörnlihütte | 2256, −10011 | 3263 | 3260 | +3 |
| Solvayhütte | 2518, −11137 | 4005 | 4003 | +2 |
| Matterhorn (OSM peak) | 2490, −11558 | 4477 | 4478 | −1 |
| Gornergrat station | −2055, −3093 | 3089 | 3089 | 0 |
| Hirli (peak) | 2174, −8233 | 2867 | 2890 | −23 (far tile, ~23 m px, smooths the peak) |

Nothing exceeds 25 m.
- Your expected "Schwarzsee ≈ 2583" is the station and hotel level. The lake itself is at 2552, and the chapel sits
  on its shore at about 2551.
- The lakes match their map levels: Stellisee 2538, Grindjisee 2334, Grünsee 2300, Mosjesee 2140, Leisee 2232.

## Other layers
- **buildings** (1931): Zermatt 1615, Findeln 111, Furi 99, Schwarzsee 9, Hörnlihütte 1, plus 96 within 120 m of the trail
  elsewhere (Zum See, Blatten, Ried).
  - Kinds: chalet 1757, hotel 130, other 18, station 7, chapel 5, hut 6, barn 6, church 2.
  - Unnamed footprints take the name and tourism tag of a POI node inside them.
  - Default heights by kind: chalet 10, hotel 14, church 18, chapel 7, station 8, barn 6, hut 8, other 6 m.
  - Where `building:levels` is tagged, height is levels×3 plus roof.
  - Overrides:
    - The Hörnlihütte gets 4 levels and 14 m. OSM has only one footprint there; the older hut beside it is not mapped.
    - The "Schwarzsee paradise" restaurant becomes the hotel "Hotel Schwarzsee".
    - The unnamed Schwarzsee chapel becomes "Kapelle Maria zum Schnee".
  - The church is the full footprint with height 18. The tower and spire are not separate in OSM.
- **lifts** (29): gondola 8, chair_lift 11, cable_car 6, funicular 2, mixed_lift 1, t-bar 1. Goods lifts and magic
  carpets are left out.
  - The Matterhorn Express is mapped in four sections. "Matterhorn Express 1" runs Zermatt–Furi. Section 2 runs
    Furi–Aroleid–Schwarzsee. Section 3 runs Schwarzsee–Furgg. Section 4 runs Furgg–Trockener Steg.
  - The Zermatt–Sunnegga funicular is flagged `tunnel: true`.
  - Each line includes all way vertices, pylons included. Station names come from aerialway=station nodes, or the
    nearest station within 150 m.
- **rail** (95 polylines, many of them yard and siding pieces; see `service`): GGB, MGB and the Riffelalptram.
  - Lines are classified by position: x < 3150 is the GGB, the rest is the MGB.
  - Tunnels are flagged. Lines are simplified to 1 m and densified to 25 m so y follows the ground.
- **water**: the Matter Vispa as one 292-point polyline, plus 6 lakes (the 4 requested plus Mosjesee and Leisee) as
  rings with a level y.
- **pois** (28): the requested landmarks, plus named peaks and viewpoints within 1 km of the trail.
  - Hinterdorf has no OSM feature, so the point is the midpoint of Hinterdorfstrasse.
  - The Air Zermatt heliport is the centroid of its 4 helipads.
- **paths** (883): every other walkable way within 400 m of the trail, clipped to that corridor and simplified to 3 m,
  as [x,y,z] polylines.

## Caveats
- `src/journey/town.ts` has outdated landmark coordinates compared with OSM.
  - CHURCH (2833, −2999) is 230 m off; OSM puts St. Mauritius at (2816, −3231).
  - The Matterhorn Express valley station (2446, −3671) is about 140 m off; OSM has (2536, −3782).
  - The station (3234, −2842) matches.
- Zermatt and Furi heights come from the far tile at about 23 m per pixel. Footprint bases (the lowest corner) on
  slopes are approximate, and steep spots such as the valley station read +14 m.
- The Hörnligrat above the hut is "informal" in OSM, and its six gaps are straight lines across rock.
