import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { followHeading, JourneyCamera, V } from '../src/journey/camera';
import type { Route } from '../src/journey/data';
import { applyOsmTrail, type Osm } from '../src/journey/osm';
import { Terrain } from '../src/journey/terrain';
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { CHAPTERS } from '../src/journey/chapters';
import { buildTimeline, followFlight, layout, MARKS } from '../src/journey/progress';

const camera = { LEN: MARKS.end, pAt: (s: number) => s / MARKS.end };
test('the opening wheel sequence lands inside About and Travel', () => {
  const { starts, gaps, max } = layout(CHAPTERS);
  for (const [id, vh] of [['about', 255], ['travel', 680]] as const) {
    const i = CHAPTERS.findIndex(c => c.id === id);
    assert.ok(vh >= starts[i] && vh < starts[i] + CHAPTERS[i].read);
  }
  const town = CHAPTERS.findIndex(c => c.id === 'zermatt');
  assert.ok(gaps[town] >= 300 && gaps[town] <= 345);
  assert.ok(gaps.every((gap,i) => i === town || gap <= 200) && max < 4000);
});

test('Tour advances monotonically and reduced motion holds each reading composition', () => {
  for (const reduced of [false, true]) {
    const tl = buildTimeline(CHAPTERS, camera, reduced);
    for (let x = 1; x <= tl.max; x++) assert.ok(tl.s(x) >= tl.s(x - 1) - 1e-7);
    assert.ok(Math.abs(tl.p(tl.max) - 1) < 1e-6);
    if (reduced) CHAPTERS.forEach((c, i) => {
      assert.equal(tl.s(tl.starts[i]), c.at);
      assert.equal(tl.s(tl.starts[i] + c.read), c.at);
    });
    console.log('Tour pins in vh', tl.starts.join(', '), 'max', tl.max);
  }
});

test('a flick down to town and immediate reversal track equally at 30, 60 and 120 Hz', () => {
  const run = (fps: number) => {
    const state = { sCam: MARKS.findeln, vel: 0 };
    const samples: number[] = [];
    for (const target of [MARKS.town0, MARKS.findeln, MARKS.town0, MARKS.town0]) {
      for (let i=0; i<fps/2; i++) {
        followFlight(state, target, 1/fps, MARKS.end);
        assert.ok(state.sCam >= MARKS.findeln && state.sCam <= MARKS.town0);
      }
      samples.push(state.sCam);
    }
    return samples;
  };
  const ref = run(120);
  for (const fps of [30,60]) run(fps).forEach((s,i) => assert.ok(Math.abs(s-ref[i]) < .001));
});

test('real Tour stays continuous at the outlet, over Zermatt and through the summit pan', async () => {
  const read = (name: string) => JSON.parse(readFileSync('public/journey/'+name+'.json','utf8'));
  const route: Route = read('route'), osm: Osm = read('osm');
  applyOsmTrail(route, osm);
  async function tile(name: 'near' | 'far' | 'horn') {
    const info = route.tiles[name], { scale, offset } = route.tilePacking?.[name] ?? route.heightPacking;
    const { data, info: { width: w, height: h } } = await sharp('public/journey/h_'+name+'.png')
      .removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const H = new Float32Array(w*h);
    for (let i=0; i<H.length; i++) H[i] = data.readUInt16BE(i*3)/scale-offset;
    return { name, info, w, h, H, sx: (info.maxX-info.minX)/w, sz: (info.maxZ-info.minZ)/h };
  }
  const terrain = new Terrain({near:await tile('near'), far:await tile('far')});
  const cam = new JourneyCamera(route, terrain);
  terrain.tiles.horn = await tile('horn');
  for (const [key,name,height] of [['church','Kirche St. Mauritius',10],['hut','Hörnlihütte',6]] as const) {
    const point = osm.pois.find(p => p.name === name)!;
    cam[key] = [point.x,terrain.groundAt(point.x,point.z)+height,point.z];
  }
  const tl = buildTimeline(CHAPTERS,cam);
  let prev = cam.at(0,0,1.6);
  // Sample every quarter vh. Bound movement per scroll unit, independently of device speed.
  for (let x=.25; x<=tl.max; x+=.25) {
    const view = cam.at(tl.p(x),0,1.6);
    const speed = 4*V.len(V.sub(view.pos,prev.pos));
    const turn = 4*V.len(V.sub(view.dir,prev.dir))*180/Math.PI;
    if (view.s < MARKS.shore) {
      assert.ok(turn < .2, 'opening pan at '+view.s);
      assert.ok(view.dir[0] <= prev.dir[0]+.00001, 'shoreline reversal at '+view.s);
    }
    const approach = view.s > 7100 && view.s < MARKS.town0;
    assert.ok(speed < (view.s < 550 ? 2 : approach ? 13 : 15), 'displacement at '+view.s);
    assert.ok(turn < (approach ? .55 : view.s > 21500 ? 1.8 : .85), 'pan at '+view.s);
    prev = view;
  }
});

test('a fast summit turn stays continuous past 60 degrees and across the yaw seam', () => {
  const facing = (degrees: number): [number,number,number] => {
    const a = degrees*Math.PI/180;
    return [Math.sin(a),0,-Math.cos(a)];
  };
  const start = facing(165), end = facing(-80);
  const first = followHeading(start,end,1/60);
  assert.ok(V.len(V.sub(first,start)) < .18);
  assert.ok(V.len(V.sub(first,end)) < V.len(V.sub(start,end)));
  let dir = first;
  for (let i=1; i<120; i++) dir = followHeading(dir,end,1/60);
  assert.ok(V.len(V.sub(dir,end)) < .001);
});
