import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { followHeading, JourneyCamera, V } from '../src/journey/camera';
import type { Route } from '../src/journey/data';
import { applyOsmTrail, type Osm } from '../src/journey/osm';
import { Terrain } from '../src/journey/terrain';
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { CHAPTERS } from '../src/journey/chapters';
import { altitudeAt, launch, MARKS, sample, Tour, trailAt, WheelSteps } from '../src/journey/progress';

const LAST = CHAPTERS.length - 1;
test('stops climb the trail in order and meet the real heights', () => {
  CHAPTERS.forEach((c, i) => assert.ok(!i || c.at > CHAPTERS[i - 1].at, c.id));
  assert.equal(CHAPTERS[LAST].at, MARKS.end);
  assert.ok(Math.abs(altitudeAt(MARKS.end) - 4478) < 3);
  for (let i = 0; i <= LAST; i++) assert.equal(trailAt(CHAPTERS, i), CHAPTERS[i].at);
  assert.equal(new Set(CHAPTERS.map(c => c.slug)).size, CHAPTERS.length);
});

const REST = { pos: 0, vel: 0, acc: 0 };
test('a glide starts softly, never overshoots and settles', () => {
  for (const to of [1, 2, 5, LAST]) {
    const f = launch(REST, to, 0);
    let last = sample(f, 0), most = 0;
    assert.ok(Math.abs(last.vel) < 1e-9, 'no jolt at the start');
    for (let t = 4; t <= 12000; t += 4) {
      const m = sample(f, t);
      assert.ok(m.pos >= last.pos - 1e-9 && m.pos <= to + 1e-9, 'to '+to+' at '+t);
      // the speed itself never jumps: under 5% of a stop per second, per stop flown, from one 4 ms step to the next
      assert.ok(Math.abs(m.vel - last.vel) < .05 * to, 'speed at '+t);
      most = Math.max(most, m.vel); last = m;
    }
    assert.equal(last.pos, to);
    assert.ok(last.done);
  }
  const one = launch(REST, 1, 0);
  assert.ok(sample(one, 120).pos > .004, 'answers at once');
  assert.ok(sample(one, 1900).pos < .75 && sample(one, 3000).pos > .88, 'and takes its time');
});

test('re-aiming in the air keeps position, speed and acceleration', () => {
  for (const [at, to] of [[200, 2], [500, 2], [600, 0], [900, 2], [1500, 2]]) {
    const tour = new Tour(LAST);
    tour.fly(1, 0);
    const before = tour.at(at);
    tour.fly(to, at);
    const after = tour.at(at);
    for (const k of ['pos', 'vel', 'acc'] as const) assert.ok(Math.abs(after[k] - before[k]) < 1e-6, k+' at '+at);
    assert.equal(tour.at(at + 12000).pos, to);
  }
});

test('a finger moves the view a little and letting go settles back', () => {
  const tour = new Tour(LAST);
  tour.jump(2);
  tour.drag(.2, 0); tour.drag(5, 50);
  const held = tour.at(1500).pos;
  assert.ok(held > 2.2 && held < 2.31, String(held));
  assert.equal(tour.target, 2);
  tour.fly(2, 1500);
  assert.equal(tour.at(12000).pos, 2);
});

test('only the stops at either end of a glide show', () => {
  const tour = new Tour(LAST);
  tour.fly(4, 0);
  const seen = new Set<number>();
  for (let t = 0; t < 12000; t += 8) { const v = tour.view(t); if (v.here > 0) seen.add(v.stop); }
  assert.deepEqual([...seen], [0, 4]);
  assert.equal(tour.view(12000).here, 1);
});

test('the pace over the ground is even through a stop', () => {
  for (let i = 1; i < LAST; i++) {
    const h = 1e-4, a = trailAt(CHAPTERS, i) - trailAt(CHAPTERS, i - h), b = trailAt(CHAPTERS, i + h) - trailAt(CHAPTERS, i);
    assert.ok(a > 0 && Math.abs(a - b) / a < .01, CHAPTERS[i].id);
  }
});

test('steps stop at both ends and queue one at most', () => {
  const tour = new Tour(LAST);
  assert.equal(tour.step(-1, 0), false);
  for (let i = 0; i < 6; i++) tour.step(1, 10);
  assert.equal(tour.target, 2);
  tour.jump(LAST);
  assert.equal(tour.step(1, 0), false);
  tour.reduced = true;
  tour.step(-1, 0);
  assert.equal(tour.flight, null);
  assert.equal(tour.at(0).pos, LAST - 1);
});

test('one gesture is one step, whatever made it', () => {
  /** feeds [time, px] events and returns the net steps */
  const run = (events: number[][]) => {
    const wheel = new WheelSteps(), tour = new Tour(LAST);
    tour.jump(3);
    for (const [t, px] of events) {
      if (tour.flight && tour.at(t).done) tour.jump(tour.target);
      const dir = wheel.feed(px, t, tour.heading(t));
      if (dir) tour.step(dir, t);
    }
    return tour.target - 3;
  };
  const flick = (t0: number, peak: number, dir = 1, tail = .93, every = 16) =>
    Array.from({ length: 60 }, (_, i) => [t0 + i * every, dir * peak * tail ** i]).filter(([, px]) => Math.abs(px) >= 1);
  assert.equal(run([[0, 100]]), 1, 'a notch');
  assert.equal(run([[0, 120], [250, 120]]), 1, 'a second notch on the way is not another stop');
  assert.equal(run([[0, 120], [3000, 120]]), 2, 'one after arriving is');
  assert.equal(run(Array.from({ length: 9 }, (_, i) => [i * 45, 100])), 1, 'a quick spin of the wheel');
  assert.equal(run(flick(0, 90)), 1, 'a flick');
  assert.equal(run(flick(0, 180, 1, .97, 40)), 1, 'a long, hard flick');
  assert.equal(run([...flick(0, 90), ...flick(450, 90)]), 1, 'two flicks in a row');
  assert.equal(run([0, 300, 600, 900].flatMap((t) => flick(t, 220).filter(([at]) => at < t + 300))), 1, 'a flurry of hard flicks');
  assert.equal(run([...flick(0, 90), ...flick(900, 300, 1, .96)]), 1, 'momentum from a flick made on the way');
  assert.equal(run([...flick(0, 90), ...flick(3000, 90)]), 2, 'a flick after arriving');
  assert.equal(run([...flick(0, 90).slice(0, 20), ...flick(340, 90, -1)]), 0, 'there and back');
  assert.equal(run([[0, 4], [16, 5], [32, 6]]), 0, 'a brush of the fingers');
  const turning = run(Array.from({ length: 40 }, (_, i) => [i * 100, 100]));
  assert.ok(turning >= 2 && turning <= 3, 'a wheel kept turning walks on: '+turning);
  const wheel = new WheelSteps();
  wheel.swallow(80, 0);
  assert.equal(wheel.feed(70, 16, 0), 0, 'momentum left over from a scrolled text');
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
  // Sample every metre and a half of trail. Bound movement per metre walked, independently of the speed of a flight.
  const step = 1.5, worst = { speed: 0, turn: 0 };
  let prev = cam.at(0,0,1.6);
  for (let s=step; s<=MARKS.end; s+=step) {
    const view = cam.at(cam.pAt(s),0,1.6);
    const speed = V.len(V.sub(view.pos,prev.pos))/step;
    const turn = V.len(V.sub(view.dir,prev.dir))*180/Math.PI/step;
    if (view.s < MARKS.shore) assert.ok(view.dir[0] <= prev.dir[0]+.00001, 'shoreline reversal at '+view.s);
    worst.speed = Math.max(worst.speed, speed); worst.turn = Math.max(worst.turn, turn);
    assert.ok(speed < 6, 'displacement at '+view.s+': '+speed);
    assert.ok(turn < .45, 'pan at '+view.s+': '+turn);
    prev = view;
  }
  console.log('per metre of trail', worst);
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
