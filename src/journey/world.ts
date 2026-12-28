// Builds the scene from the baked assets and renders one frame: reflection -> scene (plates) -> print.
import { SkiTracks } from '../game/SkiTracks';
import * as THREE from 'three';
import type { Assets, TileData, TileName, Vec3 } from './data';
import { followHeading, JourneyCamera, V } from './camera';
import { Terrain, sm, type PlayHeights } from './terrain';
import { INKS, VARIANTS, WORD_INK, type VariantKey } from './palette';
import * as S from './shaders';
import { hutBuildings, rerouteThroughTown, townBuildings, type Building } from './town';
import { Life, type Places } from './life';
import { applyOsmTrail, buildingGeometry, footMaterial, lineGeometry, lineMaterial, Movers, Path, poi, type OsmBuilding } from './osm';
import { CHAPTERS } from './chapters';
import { MARKS } from './progress';
import type { GameFrame } from '../game/Game';
import { blendViews } from '../game/view';
import type { CamView } from '../game/types';

export type Tier = 'high' | 'low';

/** Explore mode: footprints and ink lines in one 512 m square, seated on the play terrain (see cutSeats) */
type Bucket = {
  x: number; z: number;
  feet: Map<THREE.ShaderMaterial, { bs: OsmBuilding[]; mesh: THREE.Mesh | null }>;
  /** line segments: x0, z0, x1, z1, ink, lift */
  segs: number[];
  lines: THREE.LineSegments | null;
};

const MESH_RES: Record<Tier, Record<TileName, number>> = {
  high: { near: 384, horn: 640, far: 600, outer: 320 },
  low: { near: 256, horn: 384, far: 420, outer: 220 },
};

function dataTexture(bm: ImageBitmap) {
  const t = new THREE.Texture(bm as unknown as HTMLImageElement);
  t.flipY = false;
  t.colorSpace = THREE.NoColorSpace;
  t.minFilter = THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.needsUpdate = true;
  return t;
}

// ink colours are used as-is (sRGB); THREE.Color would convert hex to linear light and darken every ink
const ink = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return new THREE.Vector3(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};

const rectOf = (r: { minX: number; maxX: number; minZ: number; maxZ: number }) =>
  new THREE.Vector4(r.minX, r.minZ, r.maxX - r.minX, r.maxZ - r.minZ);

const mat = (vertexShader: string, fragmentShader: string, uniforms: Record<string, THREE.IUniform>, extra: Partial<THREE.ShaderMaterialParameters> = {}) =>
  new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader, fragmentShader, uniforms, ...extra });

// Unit shapes for the village, flat-shaded. Walls: a box standing on y = 0. Roof: a prism with its ridge along z,
// apex at y = 1. Spire: a four-sided pyramid.
function unitShapes() {
  const flat = (g: THREE.BufferGeometry) => { const n = g.index ? g.toNonIndexed() : g; n.computeVertexNormals(); return n; };
  const fit = (g: THREE.BufferGeometry) => {
    g.computeBoundingBox();
    const b = g.boundingBox!;
    g.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2);
    g.scale(1 / (b.max.x - b.min.x), 1 / (b.max.y - b.min.y), 1 / (b.max.z - b.min.z));
    return g;
  };
  const walls = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const prism = new THREE.CylinderGeometry(1, 1, 1, 3, 1);
  prism.rotateX(Math.PI / 2); prism.rotateZ(Math.PI);
  const roof = flat(fit(prism));
  const cone = new THREE.ConeGeometry(1, 1, 4, 1);
  cone.rotateY(Math.PI / 4);
  const spire = flat(fit(cone));
  return { walls, roof, spire };
}

export class World {
  scene = new THREE.Scene();
  printScene = new THREE.Scene();
  cam = new THREE.PerspectiveCamera();
  reflCam = new THREE.PerspectiveCamera();
  ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  terrain: Terrain;
  jc: JourneyCamera;
  variant: VariantKey = 'A';
  progress = 0;
  private rt: THREE.WebGLRenderTarget | null = null;
  private reflRt: THREE.WebGLRenderTarget | null = null;
  readonly skiTracks = new SkiTracks();
  private terrainMats: THREE.ShaderMaterial[] = [];
  private clipMats: THREE.ShaderMaterial[] = [];
  private skyMat: THREE.ShaderMaterial;
  private waterMat: THREE.ShaderMaterial;
  private printMat: THREE.ShaderMaterial;
  private clouds: { mesh: THREE.Mesh; base: Vec3; v: number; w: number; h: number }[] = [];
  private figure: THREE.Mesh;
  private figureFeet: Vec3;
  private disposables: { dispose(): void }[] = [];
  private water: THREE.Mesh;
  private sun: THREE.Vector3;
  /** the sun direction (unit), for materials added from outside (the game's avatar) */
  get sunDir() { return this.sun; }
  /** Explore mode's own objects (the player's figure, markers): drawn into the plates with the scene */
  gameLayer = new THREE.Group();
  private tileMeshes: Partial<Record<TileName, THREE.Mesh>> = {};
  /** 0 summer .. 1 winter (eased by the stage) */
  winter = 0;
  /** 0 while travelling .. 1 when the camera has settled; drives the breathing sway */
  idle = 0;
  /** 0..1: the image softens behind an open sheet */
  blur = 0;
  /** the word's ink (0..1) and how far below its place it sits (fraction of the view's height) */
  wordInk = 0; wordDrop = 0;
  /** the part of the view's height the word's canvas covers, from the top */
  wordSpan = 1;
  /** the mist the reading sits in: density, height as a fraction of the view, and whether it lies right across */
  mist = 0; mistTop = 0.4; mistWide = 0;
  /** 0..1, how fast the tour is flying: the lens opens a little */
  rush = 0;
  private bank = 0;
  private word: THREE.CanvasTexture | null = null;
  private pin = new THREE.Vector3();
  /** small look-around offsets (radians), added to the journey camera */
  lookYaw = 0;
  lookPitch = 0;
  life: Life;
  private winterMats: THREE.ShaderMaterial[] = [];
  private shapes = unitShapes();
  /** print-run intro: how far each plate (light, mid, shade, key) has printed, 0..1 */
  plates = new THREE.Vector4(1, 1, 1, 1);

  constructor(private assets: Assets, private tier: Tier, private reduceMotion: boolean) {
    const { route } = assets;
    this.terrain = new Terrain({ near: assets.near.tile, far: assets.far.tile });
    this.sun = new THREE.Vector3(...route.sunDir).normalize();
    const sun = this.sun;
    const nearMask = this.addTile('near', assets.near);
    this.addTile('far', assets.far);

    // sky: drawn first, behind everything
    this.skyMat = mat(S.SKY_VERT, S.SKY_FRAG, { uInvProj: { value: new THREE.Matrix4() }, uCamWorld: { value: new THREE.Matrix4() } },
      { depthTest: false, depthWrite: false });
    const quad = new THREE.PlaneGeometry(2, 2);
    const sky = new THREE.Mesh(quad, this.skyMat);
    sky.frustumCulled = false; sky.renderOrder = -10;
    this.scene.add(sky);

    // the lake: a flat plane at the lake level, clipped by the baked lake mask
    const nr = route.tiles.near;
    const wg = new THREE.PlaneGeometry(nr.maxX - nr.minX, nr.maxZ - nr.minZ);
    wg.rotateX(-Math.PI / 2); wg.translate((nr.minX + nr.maxX) / 2, 0, (nr.minZ + nr.maxZ) / 2);
    this.waterMat = mat(S.WATER_VERT, S.WATER_FRAG, {
      uMask: { value: nearMask }, uRect: { value: rectOf(nr) }, uRefl: { value: null },
      uReflVP: { value: new THREE.Matrix4() }, uSun: { value: sun }, uTime: { value: 0 }, uWinter: { value: 0 },
    });
    this.winterMats.push(this.waterMat);
    this.water = new THREE.Mesh(wg, this.waterMat);
    this.water.frustumCulled = false; this.water.renderOrder = 3;
    this.scene.add(this.water);
    this.scene.add(this.gameLayer);

    // the trail goes through Zermatt (rerouted at runtime; see town.ts) before the camera reads it
    // with OpenStreetMap data the walk follows the real paths (osm.ts); otherwise the prototype trail is rerouted
    const osm = assets.osm;
    if (osm) applyOsmTrail(route, osm);
    rerouteThroughTown(route, this.terrain);
    this.jc = new JourneyCamera(route, this.terrain, reduceMotion);
    if (osm && Math.abs(this.jc.LEN - MARKS.end) > 30) console.warn(`journey: trail is ${this.jc.LEN.toFixed(0)} m, MARKS.end ${MARKS.end}`);
    if (osm) {
      const ch = poi(osm, 'church', /Mauritius/);
      if (ch) this.jc.church = [ch.x, this.terrain.groundAt(ch.x, ch.z) + 10, ch.z];
    }

    // clouds: the photo's own cloud silhouettes, placed along the photo rays (prototype), plus a lower deck
    // around the ridge so the climb passes above cloud
    const sprite = new THREE.PlaneGeometry(2, 2);
    this.disposables.push(quad, wg, sprite);
    const { TX, TY, C0, F0, ROLL } = this.jc;
    let r0 = V.norm(V.cross(F0, [0, 1, 0])), u0 = V.cross(r0, F0);
    { const c = Math.cos(ROLL), s = Math.sin(ROLL), r2 = V.add(V.mul(r0, c), V.mul(u0, s)); u0 = V.add(V.mul(r0, -s), V.mul(u0, c)); r0 = r2; }
    const toWorld = (d: Vec3): Vec3 => V.add(V.add(V.mul(r0, d[0]), V.mul(u0, d[1])), V.mul(F0, -d[2]));
    const cloudTex = assets.clouds.map((bm) => { const t = dataTexture(bm); this.disposables.push(t); return t; });
    const areas = route.clouds.map((c) => (c.u1 - c.u0) * (c.v1 - c.v0));
    const order = [...areas.keys()].sort((a, b) => areas[a] - areas[b]);
    const addCloud = (tex: THREE.Texture, base: Vec3, w: number, h: number, v: number) => {
      const m = mat(S.SPRITE_VERT, S.CLOUD_FRAG, {
        uTex: { value: tex }, uCtr: { value: new THREE.Vector3() }, uSize: { value: new THREE.Vector2(w, h) },
        uRight: { value: new THREE.Vector3() }, uUp: { value: new THREE.Vector3() }, uClip: { value: 0 },
      });
      const mesh = new THREE.Mesh(sprite, m);
      mesh.frustumCulled = false; mesh.renderOrder = 6;
      this.scene.add(mesh); this.clipMats.push(m); this.disposables.push(m);
      this.clouds.push({ mesh, base, v, w, h });
    };
    route.clouds.forEach((c, i) => {
      const rank = route.clouds.length > 1 ? order.indexOf(i) / (route.clouds.length - 1) : 0.5, Dd = 5000 + 4000 * rank;
      const uc = (c.u0 + c.u1) / 2, vc = (c.v0 + c.v1) / 2;
      const dc = V.norm([(uc - 0.5) * 2 * TX, (0.5 - vc) * 2 * TY, -1]), Dz = Dd * -dc[2];
      const ctr = V.add(C0, V.mul(toWorld(dc), Dd));
      const w = (c.u1 - c.u0) * 2 * TX * Dz, h = (c.v1 - c.v0) * 2 * TY * Dz;
      addCloud(cloudTex[i], V.sub(ctr, V.mul(u0, h / 2)), w, h, 2 + (i % 3));
    });
    if (!new URLSearchParams(location.search).has('nolowclouds')) {
      const big = order.slice(-4);
      const sBase = this.jc.stopF[2] * this.jc.LEN, sRidge = this.jc.stopF[3] * this.jc.LEN;
      [[0.2, 1, 520], [0.55, -1, 700], [0.85, 1, 900], [1.15, -1, 620]].forEach(([f, side, off], k) => {
        const s = sBase + (sRidge - sBase) * f;
        const p = this.jc.trailAt(s), q = this.jc.trailAt(s + 40);
        const t = V.norm([q[0] - p[0], 0, q[2] - p[2]]), L: Vec3 = [-t[2] * side, 0, t[0] * side];
        const base = V.add(p, V.mul(L, off));
        base[1] = 3420 + 90 * k - route.lakeAbs;
        const ci = big[k % big.length], a = route.clouds[ci];
        const w = 420 + 120 * k, h = w * ((a.v1 - a.v0) / (a.u1 - a.u0)) * (TY / TX) * 0.75;
        addCloud(cloudTex[ci], base, w, h, 1.5);
      });
    }

    // the figure on the shore
    const figTex = dataTexture(assets.figure);
    const AP = route.trail.aidan;
    const AH = 1.75, AW = (AH * route.figureSize[0]) / route.figureSize[1];
    this.figureFeet = [AP[0], this.terrain.groundAt(AP[0], AP[2]) - 0.06, AP[2]];
    const fm = mat(S.SPRITE_VERT, S.FIGURE_FRAG, {
      uTex: { value: figTex }, uCtr: { value: new THREE.Vector3(...this.figureFeet) }, uSize: { value: new THREE.Vector2(AW, AH) },
      uRight: { value: new THREE.Vector3() }, uUp: { value: new THREE.Vector3(0, 1, 0) }, uClip: { value: 0 },
    });
    this.figure = new THREE.Mesh(sprite, fm);
    this.figure.frustumCulled = false; this.figure.renderOrder = 5;
    this.scene.add(this.figure);
    this.disposables.push(figTex, fm);

    // trees: instanced ink triangles where the orthophoto shows forest
    if (route.trees.length) {
      const cone = new THREE.ConeGeometry(0.22, 1, 7, 1); cone.translate(0, 0.5, 0);
      const tm = mat(S.TREE_VERT, S.TREE_FRAG, { uSun: { value: sun }, uClip: { value: 0 }, uWinter: { value: 0 } });
      this.winterMats.push(tm);
      const inst = new THREE.InstancedMesh(cone, tm, route.trees.length);
      const o = new THREE.Object3D();
      route.trees.forEach(([x, , z, h], i) => {
        o.position.set(x, this.terrain.groundAt(x, z) - 1.5, z); o.scale.set(h, h, h); o.rotation.y = i * 2.39; o.updateMatrix();
        inst.setMatrixAt(i, o.matrix);
      });
      inst.frustumCulled = false; inst.renderOrder = 4;
      this.scene.add(inst); this.clipMats.push(tm); this.disposables.push(cone, tm);
      this.treeMesh = inst;
    }

    // the village, then the seasonal life (skiers, gliders, snowfall)
    if (osm) {
      // real footprints; those up on the peak's tile wait for its exact ground (stage 2)
      const hr = route.tiles.horn;
      const inHorn = (b: OsmBuilding) => b.p[0][0] > hr.minX + 40 && b.p[0][0] < hr.maxX - 40 && b.p[0][1] > hr.minZ + 40 && b.p[0][1] < hr.maxZ - 40;
      this.addFootprints(osm.buildings.filter((b) => !inHorn(b)));
      this.pendingFoot = osm.buildings.filter(inHorn);
      const lm = lineMaterial(S);
      const lines = new THREE.LineSegments(lineGeometry(osm, this.terrain), lm);
      lines.frustumCulled = false; lines.renderOrder = 7;
      this.scene.add(lines);
      this.lineMesh = lines;
      this.clipMats.push(lm); this.winterMats.push(lm); this.disposables.push(lines.geometry, lm);
      this.movers = new Movers(osm, this.terrain, S);
      this.scene.add(this.movers.points);
      this.clipMats.push(this.movers.mat); this.disposables.push(this.movers);
    } else this.addBuildings(townBuildings(route, this.terrain, tier));
    {
      // where the camera stops on the way down to Zermatt and up toward the hut
      const holds = CHAPTERS.filter((c) => c.at > 200 && c.at < this.jc.LEN - 3000).map((c) => c.at);
      const views = holds.map((sh) => { const c = this.jc.at(this.jc.pAt(sh), 0, 1.6); return { pos: c.pos, dir: c.dir }; });
      let places: Places | undefined;
      if (osm) {
        const jc = this.jc, lp = (k: string, re: RegExp) => { const q = poi(osm, k, re); return q ? [q.x, q.y, q.z] as Vec3 : undefined; };
        places = {
          trail: new Path(route.trail.points), town: [jc.sTown0, jc.sTown1], schwarzsee: MARKS.schwarzsee,
          hut: jc.stopF[2] * jc.LEN, summit: jc.LEN, heliport: lp('heliport', /Air Zermatt/), helipad: lp('helipad', /Hörnli/),
        };
        // the winter runs: skiers come down toward Zermatt from Sunnegga and down the Furi runs too
        for (const sv of [MARKS.town0 - 1500, MARKS.town1 + 900, MARKS.furi + 300, MARKS.schwarzsee - 600]) {
          const c = jc.at(jc.pAt(sv), 0, 1.6); views.push({ pos: c.pos, dir: c.dir });
        }
      }
      this.life = new Life(this.scene, route, this.terrain, tier, views, places);
    }
    this.clipMats.push(...this.life.clipMats);
    this.disposables.push(this.life, this.shapes.walls, this.shapes.roof, this.shapes.spire);

    // print pass
    this.printMat = mat(S.PRINT_VERT, S.PRINT_FRAG, {
      tPlates: { value: null }, tGeo: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uTime: { value: 0 },
      uDrift: { value: 1 }, uPx: { value: 1 }, uTwoInk: { value: 0 }, uPlates: { value: this.plates },
      uPaper: { value: ink(INKS.paper) }, uInkY: { value: ink(INKS.light) },
      uInkO: { value: ink(INKS.mid) }, uInkB: { value: ink(INKS.blue) }, uInkK: { value: ink(INKS.black) },
      uBlur: { value: 0 }, tWord: { value: null }, uWord: { value: new THREE.Vector3(0, 0, 1) }, uMist: { value: new THREE.Vector3(0, 0.4, 0) }, uInkWord: { value: ink(WORD_INK) },
      uReg: { value: [new THREE.Vector2(0.9, -0.4), new THREE.Vector2(-0.7, 0.6), new THREE.Vector2(0.35, 0.55), new THREE.Vector2(0, 0)] },
    }, { depthTest: false, depthWrite: false });
    const pq = new THREE.Mesh(quad, this.printMat);
    pq.frustumCulled = false;
    this.printScene.add(pq);
    this.disposables.push(this.printMat);
  }

  private pendingFoot: OsmBuilding[] = [];
  private smoothDir: Vec3 | null = null;
  private lastTime = -1;
  private movers: Movers | null = null;

  /** Buildings from their real outlines (osm.ts), as one mesh. */
  private addFootprints(bs: OsmBuilding[]) {
    if (!bs.length) return;
    const m = footMaterial(S, this.sun);
    this.clipMats.push(m); this.winterMats.push(m); this.disposables.push(m);
    if (this.seat) { this.cutFeet(bs, m, true); return; }   // Explore's play terrain is already in
    const g = buildingGeometry(bs, this.terrain);
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false; mesh.renderOrder = 4;
    this.scene.add(mesh);
    this.feet.push({ bs, m, mesh });
    this.disposables.push(g);
  }

  /** Walls, roofs and (for towers) spires for a set of buildings, as three instanced meshes. */
  private addBuildings(bs: Building[]) {
    if (!bs.length) return;
    const parts: { geo: THREE.BufferGeometry; roof: number; items: { m: THREE.Matrix4; size: [number, number, number]; kind: number }[] }[] = [
      { geo: this.shapes.walls, roof: 0, items: [] }, { geo: this.shapes.roof, roof: 1, items: [] }, { geo: this.shapes.spire, roof: 2, items: [] },
    ];
    const o = new THREE.Object3D();
    const put = (i: number, b: Building, y: number, size: [number, number, number]) => {
      o.position.set(b.x, y, b.z); o.rotation.set(0, b.rot, 0); o.scale.set(...size); o.updateMatrix();
      parts[i].items.push({ m: o.matrix.clone(), size, kind: b.kind });
    };
    for (const b of bs) {
      // sunk 4 m so none float where the coarse mesh dips below the data
      put(0, b, b.y - 4, [b.w, b.h + 4, b.d]);
      if (b.kind === 2) put(2, b, b.y + b.h, [b.w * 1.05, b.roof, b.d * 1.05]);
      else put(1, b, b.y + b.h - 0.4, [b.w * 1.16, b.roof, b.d * 1.1]);   // eaves past the walls
    }
    for (const part of parts) {
      if (!part.items.length) continue;
      const g = part.geo.clone();
      const n = part.items.length;
      const size = new Float32Array(n * 3), kind = new Float32Array(n);
      part.items.forEach((it, i) => { size.set(it.size, i * 3); kind[i] = it.kind; });
      g.setAttribute('aSize', new THREE.InstancedBufferAttribute(size, 3));
      g.setAttribute('aKind', new THREE.InstancedBufferAttribute(kind, 1));
      const m = mat(S.BUILDING_VERT, S.BUILDING_FRAG, { uSun: { value: this.sun }, uClip: { value: 0 }, uRoof: { value: part.roof }, uWinter: { value: 0 } });
      const inst = new THREE.InstancedMesh(g, m, n);
      part.items.forEach((it, i) => inst.setMatrixAt(i, it.m));
      inst.frustumCulled = false; inst.renderOrder = 4;
      this.scene.add(inst);
      this.clipMats.push(m); this.winterMats.push(m); this.disposables.push(g, m);
    }
  }

  /** Builds (or rebuilds) one terrain tile's mesh; returns its mask texture. */
  private meshSteps(n: TileName, terrain: Terrain) {
    const info = this.assets.route.tiles[n], r = MESH_RES[this.tier][n];
    const nz = Math.max(2, Math.round(r * Math.min(1, (info.maxZ - info.minZ) / (info.maxX - info.minX))));
    const nx = Math.max(2, Math.round((nz * (info.maxX - info.minX)) / (info.maxZ - info.minZ)));
    return terrain.geometrySteps(n, nx, nz);
  }

  private addTile(n: TileName, data: TileData, prepared?: THREE.BufferGeometry) {
    const kind = { near: 0, horn: 1, far: 2, outer: 3 }[n];
    let g = prepared;
    if (!g) {
      const build = this.meshSteps(n, this.terrain);
      let result = build.next();
      while (!result.done) result = build.next();
      g = result.value;
    }
    const tex = dataTexture(data.mask);
    const m = mat(S.TERRAIN_VERT, S.TERRAIN_FRAG, {
      uMask: { value: tex }, uRect: { value: rectOf(data.tile.info) }, uSun: { value: this.sun },
      uLakeAbs: { value: this.assets.route.lakeAbs }, uContour: { value: 0.15 }, uClip: { value: 0 },
      uTracks: { value: null }, uTrackRect: { value: this.skiTracks.rect },
      uMaskKind: { value: kind }, uHatch: { value: 1 }, uSnowLine: { value: 3050 }, uLinePx: { value: 1 }, uWinter: { value: 0 },
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    mesh.renderOrder = kind;
    this.scene.add(mesh);
    this.tileMeshes[n] = mesh;
    this.terrainMats.push(m); this.clipMats.push(m);
    this.disposables.push(g, m, tex);
    return tex;
  }

  /** A material for more terrain (Explore mode's play chunks): the tiles' own shader, sharing their live uniforms
   *  (seasons, contours, hatching, the reflection clip), with its own mask (R AO, G sun, B forest) over its own rect. */
  terrainMaterial(mask: THREE.Texture, rect: THREE.Vector4) {
    const far = this.tileMeshes.far!.material as THREE.ShaderMaterial;
    return mat(S.TERRAIN_VERT, S.TERRAIN_FRAG, { ...far.uniforms, uMask: { value: mask }, uRect: { value: rect }, uMaskKind: { value: 2 } });
  }

  /** Explore mode's play terrain, before it attaches: the far tile's re-fit and the cut of what stands on the ground
   *  into buckets, done a few milliseconds a frame (step(ms) until it returns true) so attaching takes one quick frame. */
  preparePlay(play: PlayHeights, rect: { minX: number; maxX: number; minZ: number; maxZ: number }) {
    const far = this.tileMeshes.far, fit = this.terrain.refitter('far', rect, play);
    let cut = !!this.seat;
    const step = (ms: number) => {
      if (fit && !fit.step(ms)) return false;
      if (!cut) { this.cutSeats(rect); cut = true; return false; }
      return true;
    };
    this.prepared = { play, step, apply: () => { if (fit && far) fit.apply(far.geometry); } };
    return step;
  }
  private prepared: { play: PlayHeights; step: (ms: number) => boolean; apply: () => void } | null = null;

  /** Explore mode's play terrain (game/terrain/PlayTerrain): its heights become the ground, its meshes join the scene
   *  and the far tile sinks under its rect (prepared by preparePlay, else here and now). null takes it away again. */
  attachPlay(play: PlayHeights | null, rect: { minX: number; maxX: number; minZ: number; maxZ: number }, object: THREE.Object3D) {
    this.terrain.play = play;
    if (play) this.scene.add(object); else this.scene.remove(object);
    const far = this.tileMeshes.far;
    if (play && this.prepared?.play === play) this.prepared.apply();
    else if (far) this.terrain.refitter('far', rect, play)?.apply(far.geometry);
    this.prepared = null;
    if (play && !this.seat) this.cutSeats(rect);
    // the far tile still meets the play terrain's edge (both at the far heights there); where they overlap, play wins
    if (far) {
      const m = far.material as THREE.ShaderMaterial;
      m.polygonOffset = !!play; m.polygonOffsetFactor = 2; m.polygonOffsetUnits = 4;
    }
  }

  // ---------------------------------------------------------------- Explore: what stands on the ground follows it
  // Footprints, the ink lines (footpaths, the route, rails, the river) and the trees were seated on the tiles' ground.
  // When the play terrain attaches they are re-cut into 512 m buckets on its chunk grid and seated on it a few
  // milliseconds a frame (nearest first); the old meshes stay up until every bucket is ready, then swap in one frame.
  // A bucket is seated again when finer heights arrive under it (groundChanged), so nothing floats or sinks.
  private feet: { bs: OsmBuilding[]; m: THREE.ShaderMaterial; mesh: THREE.Mesh }[] = [];
  private lineMesh: THREE.LineSegments | null = null;
  private treeMesh: THREE.InstancedMesh | null = null;
  private seat: { x0: number; z0: number; size: number; buckets: Map<string, Bucket>; pending: Set<Bucket> | null; group: THREE.Group } | null = null;

  private bucket(x: number, z: number) {
    const S = this.seat!, i = Math.floor((x - S.x0) / S.size), j = Math.floor((z - S.z0) / S.size), key = `${i},${j}`;
    let b = S.buckets.get(key);
    if (!b) S.buckets.set(key, b = { x: S.x0 + i * S.size, z: S.z0 + j * S.size, feet: new Map(), segs: [], lines: null });
    return b;
  }

  private cutFeet(bs: OsmBuilding[], m: THREE.ShaderMaterial, seatNow: boolean) {
    const touched = new Set<Bucket>();
    for (const b of bs) {
      const k = this.bucket(b.p[0][0], b.p[0][1]);
      let f = k.feet.get(m);
      if (!f) k.feet.set(m, f = { bs: [], mesh: null });
      f.bs.push(b);
      touched.add(k);
    }
    for (const k of touched) if (seatNow && !this.seat!.pending) this.seatBucket(k); else this.seat!.pending?.add(k);
  }

  private cutSeats(rect: { minX: number; minZ: number }) {
    this.seat = { x0: rect.minX, z0: rect.minZ, size: 512, buckets: new Map(), pending: null, group: new THREE.Group() };
    for (const f of this.feet) this.cutFeet(f.bs, f.m, false);
    const osm = this.assets.osm;
    if (osm && this.lineMesh) {
      // Subdivide mapped features to follow the 4 m relief.
      const add = (line: Vec3[], w: number, lift: number) => {
        for (let i = 0; i < line.length - 1; i++) {
          const a = line[i], b = line[i + 1], l = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(1, Math.ceil(l / 6));
          for (let k = 0; k < n; k++) {
            const x0 = a[0] + ((b[0] - a[0]) * k) / n, z0 = a[2] + ((b[2] - a[2]) * k) / n;
            const x1 = a[0] + ((b[0] - a[0]) * (k + 1)) / n, z1 = a[2] + ((b[2] - a[2]) * (k + 1)) / n;
            this.bucket((x0 + x1) / 2, (z0 + z1) / 2).segs.push(x0, z0, x1, z1, w, lift);
          }
        }
      };
      for (const p of osm.paths) add(p, 0.35, 1.2);
      for (const r of osm.rail) add(r.line, 0.75, 0.8);
      for (const r of osm.water.rivers) add(r.line, 0.6, 0.5);
    }
    this.seat.pending = new Set(this.seat.buckets.values());
  }

  /** Seats pending buckets, nearest to (x, z) first, for about `ms` milliseconds; swaps them in once all are done. */
  seatStep(ms: number, x: number, z: number) {
    const S = this.seat;
    if (!S?.pending) return;
    const t0 = performance.now(), half = S.size / 2;
    while (S.pending.size && performance.now() - t0 < ms) {
      let best: Bucket | null = null, bd = Infinity;
      for (const k of S.pending) { const d = Math.hypot(k.x + half - x, k.z + half - z); if (d < bd) { bd = d; best = k; } }
      S.pending.delete(best!);
      this.seatBucket(best!);
    }
    if (S.pending.size) return;
    S.pending = null;
    for (const f of this.feet) { this.scene.remove(f.mesh); f.mesh.geometry.dispose(); }
    this.feet = [];
    const osm = this.assets.osm, old = this.lineMesh;
    if (osm && old) {
      // the lifts (cables in the air, pylons) stay one mesh, on the new ground
      old.geometry.dispose();
      old.geometry = lineGeometry({ ...osm, paths: [], rail: [], water: { ...osm.water, rivers: [] } }, this.terrain);
      this.disposables.push(old.geometry);
    }
    this.scene.add(S.group);
    this.seatTrees(-Infinity, Infinity, -Infinity, Infinity);
  }

  private seatBucket(k: Bucket) {
    for (const [m, f] of k.feet) {
      const g = buildingGeometry(f.bs, this.terrain);
      g.computeBoundingSphere();
      if (f.mesh) { f.mesh.geometry.dispose(); f.mesh.geometry = g; continue; }
      f.mesh = new THREE.Mesh(g, m);
      f.mesh.renderOrder = 4;
      this.seat!.group.add(f.mesh);
    }
    if (k.segs.length && this.lineMesh) {
      const sg = k.segs, n = sg.length / 6, pos = new Float32Array(n * 6), ink = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) {
        const o = i * 6;
        pos[i * 6] = sg[o]; pos[i * 6 + 1] = this.terrain.groundAt(sg[o], sg[o + 1]) + sg[o + 5]; pos[i * 6 + 2] = sg[o + 1];
        pos[i * 6 + 3] = sg[o + 2]; pos[i * 6 + 4] = this.terrain.groundAt(sg[o + 2], sg[o + 3]) + sg[o + 5]; pos[i * 6 + 5] = sg[o + 3];
        ink[i * 2] = ink[i * 2 + 1] = sg[o + 4];
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('aInk', new THREE.BufferAttribute(ink, 1));
      g.computeBoundingSphere();
      if (k.lines) { k.lines.geometry.dispose(); k.lines.geometry = g; }
      else {
        k.lines = new THREE.LineSegments(g, this.lineMesh.material);
        k.lines.renderOrder = 7;
        this.seat!.group.add(k.lines);
      }
    }
  }

  private seatTrees(x0: number, x1: number, z0: number, z1: number) {
    const inst = this.treeMesh;
    if (!inst) return;
    const o = new THREE.Object3D();
    let any = false;
    this.assets.route.trees.forEach(([x, , z, h], i) => {
      if (x < x0 || x > x1 || z < z0 || z > z1) return;
      o.position.set(x, this.terrain.groundAt(x, z) - 1.5, z); o.scale.set(h, h, h); o.rotation.y = i * 2.39; o.updateMatrix();
      inst.setMatrixAt(i, o.matrix);
      any = true;
    });
    if (any) inst.instanceMatrix.needsUpdate = true;
  }

  /** The play terrain has finer heights inside r: seat what stands there again. */
  groundChanged(r: { minX: number; maxX: number; minZ: number; maxZ: number }) {
    const S = this.seat;
    if (!S) return;
    for (const k of S.buckets.values())
      if (k.x < r.maxX && k.x + S.size > r.minX && k.z < r.maxZ && k.z + S.size > r.minZ && !S.pending?.has(k)) this.seatBucket(k);
    if (!S.pending) this.seatTrees(r.minX, r.maxX, r.minZ, r.maxZ);
  }

  /** Stage 2, once it has streamed in: the peak at full resolution (the far tile is rebuilt to sit under it)
   *  and the coarse outer ring out to the horizon. */
  private detailBuild?: Generator<void, void>;

  addStage2(horn: TileData, outer: TileData | null) {
    const build = this.detailBuild ??= this.streamDetail(horn, outer);
    const deadline = performance.now() + 2;
    do {
      if (build.next().done) return true;
    } while (performance.now() < deadline);
    return false;
  }

  private *streamDetail(horn: TileData, outer: TileData | null) {
    // Publish heights and triangles together. Never expose a half-built tile
    // to a player who has already entered Explore while the peak streams.
    const staging = new Terrain({ ...this.terrain.tiles, horn: horn.tile });
    const peak = yield* this.meshSteps('horn', staging);
    this.terrain.tiles.horn = horn.tile;
    this.terrain.meshes.horn = staging.meshes.horn;
    this.addTile('horn', horn, peak);
    // Only the rectangle under the new peak changes on the far mesh.
    this.terrain.refitter('far', horn.tile.info, this.terrain.play)?.apply(this.tileMeshes.far!.geometry);
    if (outer) {
      yield;
      staging.tiles.outer = outer.tile;
      const horizon = yield* this.meshSteps('outer', staging);
      this.terrain.tiles.outer = outer.tile;
      this.terrain.meshes.outer = staging.meshes.outer;
      this.addTile('outer', outer, horizon);
    }
    // the hut, now that the ground under it is exact; the camera frames its establishing shot on it
    const osm = this.assets.osm, hp = osm && poi(osm, 'hut', /Hörnli/);
    if (osm && hp) {
      this.addFootprints(this.pendingFoot);
      this.pendingFoot = [];
      this.jc.hut = [hp.x, this.terrain.groundAt(hp.x, hp.z) + 6, hp.z];
    } else {
      const hut = hutBuildings(this.assets.route, this.terrain);
      this.addBuildings(hut);
      this.jc.hut = [hut[0].x, hut[0].y + 6, hut[0].z];
    }
  }

  /** The big word, drawn on a transparent canvas as wide as the view. */
  setWord(canvas: HTMLCanvasElement) {
    this.word?.dispose();
    this.word = new THREE.CanvasTexture(canvas);
    this.word.generateMipmaps = false;
    this.word.minFilter = THREE.LinearFilter;
  }

  /** Directions out of a stop's framing (x, y in 0..1 of a 16:9 view, from the top left), for pinning labels to the
   *  mountain: pinned() turns them into places in whatever the camera shows now. */
  bearings(s: number, points: readonly (readonly [number, number])[]): Vec3[] {
    const st = this.jc.at(this.jc.pAt(s), 0, 16 / 9), f = st.frustum;
    return points.map(([x, y]) => {
      const a = (f.l + (f.r - f.l) * x) / f.near, b = (f.t + (f.b - f.t) * y) / f.near;
      return V.add(st.dir, V.add(V.mul(st.right, a), V.mul(st.up, b)));
    });
  }
  /** where a bearing falls in the current view, 0..1 from the top left */
  pinned(d: Vec3): [number, number] {
    const q = this.pin.set(d[0], d[1], d[2]).add(this.cam.position).project(this.cam);
    return [(q.x + 1) / 2, (1 - q.y) / 2];
  }

  private targets(w: number, h: number) {
    if (this.rt && this.rt.width === w && this.rt.height === h) return;
    this.rt?.dispose(); this.reflRt?.dispose();
    const opts = { count: 2, type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true };
    this.rt = new THREE.WebGLRenderTarget(w, h, opts);
    this.rt.textures[1].minFilter = this.rt.textures[1].magFilter = THREE.NearestFilter;
    this.reflRt = new THREE.WebGLRenderTarget(Math.max(2, w >> 1), Math.max(2, h >> 1), opts);
  }

  private setCamera(c: THREE.PerspectiveCamera, pos: Vec3, dir: Vec3, up: Vec3, f: { l: number; r: number; b: number; t: number; near: number; far: number }) {
    c.position.set(...pos);
    c.up.set(...up);
    c.lookAt(pos[0] + dir[0], pos[1] + dir[1], pos[2] + dir[2]);
    c.updateMatrixWorld(true);
    c.near = f.near; c.far = f.far;
    c.projectionMatrix.makePerspective(f.l, f.r, f.t, f.b, f.near, f.far);
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
  }

  render(gl: THREE.WebGLRenderer, w: number, h: number, dpr: number, time: number, game?: GameFrame | null) {
    this.targets(w, h);
    const v = VARIANTS[this.variant];
    let st = this.jc.at(this.progress, time, w / h);
    // Ease the look direction through the panorama even during fast scrolls.
    // Keep the opening photo roll, fixed-time captures and reduced motion exact.
    {
      const dt = this.lastTime < 0 ? 1 : Math.min(0.1, Math.max(0, time - this.lastTime));
      this.lastTime = time;
      const sd = this.smoothDir, d = st.dir;
      if (!sd || dt <= 0 || st.s < 60 || this.reduceMotion) this.smoothDir = [...d] as Vec3;
      else {
        const f = followHeading(sd, d, dt);
        this.smoothDir = f;
        const r = V.norm(V.cross(f, [0, 1, 0]));
        st.dir = f; st.right = r; st.up = V.cross(r, f);
        // lean into the bends like something with wings, and open the lens a touch at speed
        const turned = Math.atan2(sd[2] * f[0] - sd[0] * f[2], sd[0] * f[0] + sd[2] * f[2]) / dt;
        const lean = game ? 0 : Math.max(-0.055, Math.min(0.055, turned * 0.1)) * this.rush;
        this.bank += (lean - this.bank) * (1 - Math.exp(-dt * 2.6));
        if (Math.abs(this.bank) > 1e-5) {
          const c = Math.cos(this.bank), s = Math.sin(this.bank), up = st.up;
          st.up = V.add(V.mul(up, c), V.mul(r, -s));
          st.right = V.add(V.mul(r, c), V.mul(up, s));
        }
      }
    }
    if (this.rush > 0.001 && !game) {
      const z = 1 + 0.09 * this.rush, f = st.frustum;
      st.frustum = { ...f, l: f.l * z, r: f.r * z, b: f.b * z, t: f.t * z };
    }
    // look-around on top of the journey camera: turn about the vertical (positive yaw looks right), then tilt
    // about the turned camera's own right axis; the whole basis turns, so any roll is kept
    if (this.lookYaw || this.lookPitch) {
      const rot = (v: Vec3, a: Vec3, ang: number): Vec3 => {
        const c = Math.cos(ang), s = Math.sin(ang), d = a[0] * v[0] + a[1] * v[1] + a[2] * v[2];
        const x: Vec3 = [a[1] * v[2] - a[2] * v[1], a[2] * v[0] - a[0] * v[2], a[0] * v[1] - a[1] * v[0]];
        return [v[0] * c + x[0] * s + a[0] * d * (1 - c), v[1] * c + x[1] * s + a[1] * d * (1 - c), v[2] * c + x[2] * s + a[2] * d * (1 - c)];
      };
      const Y: Vec3 = [0, 1, 0];
      const r = rot(st.right, Y, -this.lookYaw);
      let f = rot(st.dir, Y, -this.lookYaw), u = rot(st.up, Y, -this.lookYaw);
      // keep the tilt short of straight up or down
      const el = Math.asin(Math.max(-1, Math.min(1, f[1])));
      const pitch = Math.max(-1.1 - el, Math.min(1.1 - el, this.lookPitch));
      f = rot(f, r, pitch); u = rot(u, r, pitch);
      st.dir = V.norm(f); st.right = V.norm(r); st.up = V.norm(u);
    }
    // Explore mode: the game camera takes over from the journey camera in one continuous move (k 0..1), on an arc
    const gk = game ? game.k : 0;
    if (game && gk > 0) {
      const f = st.frustum, A = w / h, e = gk * gk * (3 - 2 * gk);
      const tour: CamView = { pos: st.pos, dir: st.dir, up: st.up, fovY: 2 * Math.atan((f.t - f.b) / (2 * f.near)), near: f.near, far: f.far };
      const b = gk >= 1 ? game.view : blendViews(tour, game.view, gk, game.lift);
      const near = gk >= 1 ? game.view.near : f.near + (game.view.near - f.near) * e;
      const ty = Math.tan(game.view.fovY / 2), mix = (a: number, c: number) => a + (c - a) * e;
      const r = V.norm(V.cross(b.dir, [0, 1, 0])), u = V.cross(r, b.dir);
      st = {
        ...st, pos: b.pos, dir: b.dir, up: u, right: r,
        frustum: {
          l: mix(f.l / f.near, -ty * A) * near, r: mix(f.r / f.near, ty * A) * near,
          b: mix(f.b / f.near, -ty) * near, t: mix(f.t / f.near, ty) * near, near, far: Math.max(f.far, game.view.far),
        },
      };
    }
    // seasons: snow comes down the mountain to the valley floor
    const wn = this.winter, wOn = wn > 0.5 ? 1 : 0;
    if (!game || !wOn) this.skiTracks.clear();
    for (const m of this.terrainMats) {
      m.uniforms.uSnowLine.value = 3050 - 2150 * wn;
      m.uniforms.uWinter.value = wOn;
      m.uniforms.uTracks.value = this.skiTracks.rect.w ? this.skiTracks.texture : null;
    }
    for (const m of this.winterMats) m.uniforms.uWinter.value = wOn;
    // Re-seated route chunks share this material. Keep map ink out of the ride.
    if (this.lineMesh) (this.lineMesh.material as THREE.Material).visible = !game;
    this.life.update(time, wn, dpr, st.right, st.up, !game);
    // The tour uses map symbols. Explore draws actual cars on the ride cables.
    if (this.movers) this.movers.points.visible = !game;
    if (!game) this.movers?.update(time, dpr, (h * st.frustum.near) / (st.frustum.t - st.frustum.b));
    // contours come forward on the ridge (and everywhere in variant C)
    const ridge = sm(0.6, 0.75, this.progress) * (1 - 0.6 * sm(0.8, 1.0, this.progress));
    const contour = Math.max(v.contour, 0.12 + 0.75 * ridge);
    for (const m of this.terrainMats) {
      m.uniforms.uContour.value = contour; m.uniforms.uHatch.value = v.hatch; m.uniforms.uLinePx.value = dpr;
    }
    this.printMat.uniforms.uTwoInk.value = v.twoInk ? 1 : 0;

    this.setCamera(this.cam, st.pos, st.dir, st.up, st.frustum);

    // billboards face the camera
    const right = new THREE.Vector3(...st.right), up = new THREE.Vector3(...st.up);
    for (const c of this.clouds) {
      const m = c.mesh.material as THREE.ShaderMaterial;
      m.uniforms.uCtr.value.set(c.base[0] + c.v * time, c.base[1], c.base[2] - c.v * 0.3 * time);
      m.uniforms.uRight.value.copy(right); m.uniforms.uUp.value.copy(up);
    }
    const fm = this.figure.material as THREE.ShaderMaterial;
    fm.uniforms.uRight.value.set(st.right[0], 0, st.right[2]).normalize();
    // the cut-out figure at the lake is Aidan; in Explore mode the player is
    const figureOn = gk === 0 && V.len(V.sub(st.pos, this.figureFeet)) < 600;
    this.figure.visible = figureOn;

    // 1. reflection (mirror about the lake surface), only while the lake is in view
    const lakeOn = st.pos[1] < 400 && (gk > 0 ? Math.hypot(st.pos[0], st.pos[2]) < 1600 : st.s < 2500);
    this.water.visible = lakeOn;
    if (lakeOn && !wOn && this.reflRt) {
      const mp: Vec3 = [st.pos[0], -st.pos[1], st.pos[2]], md: Vec3 = [st.dir[0], -st.dir[1], st.dir[2]], mu: Vec3 = [st.up[0], -st.up[1], st.up[2]];
      this.setCamera(this.reflCam, mp, md, mu, { ...st.frustum, near: Math.max(st.frustum.near, 1) });
      for (const m of this.clipMats) m.uniforms.uClip.value = 1;
      this.updateSky(this.reflCam);
      this.figure.visible = false; this.water.visible = false;
      gl.setRenderTarget(this.reflRt); gl.clear(); gl.render(this.scene, this.reflCam);
      for (const m of this.clipMats) m.uniforms.uClip.value = 0;
      this.water.visible = true; this.figure.visible = figureOn;
      this.waterMat.uniforms.uRefl.value = this.reflRt.textures[0];
      this.waterMat.uniforms.uReflVP.value.multiplyMatrices(this.reflCam.projectionMatrix, this.reflCam.matrixWorldInverse);
    }
    this.waterMat.uniforms.uTime.value = time;

    // 2. scene into the plates
    this.updateSky(this.cam);
    gl.setRenderTarget(this.rt); gl.clear(); gl.render(this.scene, this.cam);

    // 3. print
    const pm = this.printMat.uniforms;
    pm.tPlates.value = this.rt!.textures[0]; pm.tGeo.value = this.rt!.textures[1];
    pm.uRes.value.set(w, h); pm.uTime.value = time; pm.uPx.value = dpr;
    pm.uDrift.value = this.reduceMotion ? 0 : 1 + 0.35 * Math.sin(time * 0.21);
    pm.uBlur.value = this.blur * 5;
    pm.uWord.value.set(this.word ? this.wordInk : 0, this.wordDrop, this.wordSpan);
    pm.uMist.value.set(this.mist, this.mistTop, this.mistWide);
    pm.tWord.value = this.word;
    gl.setRenderTarget(null); gl.render(this.printScene, this.ortho);
    // 4. snowfall, straight onto the print
    if (wn > 0.01) {
      const ac = gl.autoClear;
      gl.autoClear = false;
      gl.render(this.life.snowScene, this.cam);
      gl.autoClear = ac;
    }
    return st;
  }

  private updateSky(c: THREE.PerspectiveCamera) {
    this.skyMat.uniforms.uInvProj.value.copy(c.projectionMatrixInverse);
    this.skyMat.uniforms.uCamWorld.value.copy(c.matrixWorld);
  }

  dispose() {
    this.rt?.dispose(); this.reflRt?.dispose(); this.word?.dispose();
    this.skiTracks.texture.dispose();
    for (const d of this.disposables) d.dispose();
    for (const k of this.seat?.buckets.values() ?? []) {
      for (const f of k.feet.values()) f.mesh?.geometry.dispose();
      k.lines?.geometry.dispose();
    }
  }
}
