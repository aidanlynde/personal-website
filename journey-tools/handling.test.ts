// Deterministic controller checks. Compile to CommonJS with tsc and run with node --test.
import { readFileSync } from 'node:fs';
import { buildCheckpoints, shouldAutoRead } from '../src/game/checkpoints';
import { SHORE, shoreDistance } from '../src/game/lakeshore';
import { LINES, hitsLip } from '../src/game/jumps';
import { WALK } from '../src/game/player/foot';
import { TrailIndex } from '../src/game/trails/TrailIndex';
import { Buildings, pushOut } from '../src/game/trails/geom';
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { WorldObstacles } from '../src/game/trails/Obstacles';
import { Player } from '../src/game/player/Player';
import { ChaseCamera } from '../src/game/camera';
import type { InputState, World3 } from '../src/game/types';

const flat: World3 = {
  ground: { groundAt: () => 0, normalAt: () => [0, 1, 0] },
  trails: null, obstacles: null, season: 'summer', time: 0,
};
const idle: InputState = {
  move: [0, 0], boost: false, brake: false, jump: false, interact: false,
  switchActivity: false, map: false, back: false, reset: false, look: [0, 0], source: 'keyboard',
};

test('a steep arrival stays still until the player takes control', () => {
  const ridge: World3 = { ...flat, ground: { groundAt: x => x, normalAt: () => [-Math.SQRT1_2, Math.SQRT1_2, 0] } };
  const p = new Player();
  p.spawn([0, 0, 0], 0, ridge);
  for (let i = 0; i < 600; i++) p.update(1 / 60, idle, ridge);
  assert.deepEqual(p.state.pos, [0, 0, 0]);
  p.update(1 / 30, { ...idle, move: [-1, 0] }, ridge);
  assert.ok(p.state.speed > 0);
});

for (const activity of ['bike', 'ski'] as const) {
  const w: World3 = { ...flat, season: activity === 'ski' ? 'winter' : 'summer' };
  test(activity + ' accelerates on flat ground and reverses steering within 180 ms', () => {
    const p = new Player();
    p.spawn([0, 0, 0], 0, w, activity);
    for (let i = 0; i < 60; i++) p.update(1 / 60, { ...idle, move: [0, 1] }, w);
    assert.ok(p.state.speed > 2);
    for (let i = 0; i < 24; i++) p.update(1 / 120, { ...idle, move: [1, 1] }, w);
    assert.ok(p.state.pose.steer > 0.99);
    let frames = 0;
    while (p.state.pose.steer > -0.99 && frames < 60) {
      p.update(1 / 120, { ...idle, move: [-1, 1] }, w);
      frames++;
    }
    console.log(activity, 'full steering reversal', Math.round(frames * 1000 / 120), 'ms');
    assert.ok(frames / 120 < 0.18);
  });
  test(activity + ' follows the same line at 30, 60 and 120 Hz', () => {
    const runs = [30, 60, 120].map(hz => {
      const p = new Player(), camera = new ChaseCamera();
      p.spawn([0, 0, 0], 0, w, activity);
      camera.snap(p.state, w.ground);
      for (let i = 0; i < hz * 3; i++) {
        const input: InputState = { ...idle, move: [i < hz ? 0 : i < hz * 2 ? 0.5 : -0.5, 1] };
        p.update(1 / hz, input, w);
        camera.update(1 / hz, p.state, input, w.ground);
      }
      return { pos: p.state.pos, yaw: camera.yaw };
    });
    for (const run of runs) {
      assert.ok(Math.hypot(...run.pos.map((v, i) => v - runs[0].pos[i])) < 0.1);
      assert.ok(Math.abs(run.yaw - runs[0].yaw) < 0.06);
    }
  });
}


for (const id of ['zermatt', 'hut']) test(id + ' arrival keeps the camera and first 36 metres clear of buildings', () => {
  const osm = JSON.parse(readFileSync('public/journey/osm.json', 'utf8'));
  const buildings = new Buildings(osm.buildings, () => 0);
  const stop = buildCheckpoints(osm, [0, 0, 0], () => 0).find(c => c.id === id);
  assert.ok(stop);
  const { pos, yaw } = stop.spawn;
  assert.ok(Math.hypot(pos[0] - stop.pos[0], pos[2] - stop.pos[2]) < stop.radius);
  for (let d = -6; d <= 36; d++) {
    const x = pos[0] + d * Math.sin(yaw), z = pos[2] - d * Math.cos(yaw);
    buildings.near(x, z, 1.5, f => assert.equal(pushOut(x, z, 1.5, f.ring), null, 'blocked at ' + d + ' m'));
  }
});

test('the initial lake heading reaches the flag in a short walk inside About', () => {
  const lake = buildCheckpoints(null, [0, 0, 0], () => 0).find(c => c.id === 'stellisee');
  assert.ok(lake);
  const { pos, yaw } = lake.spawn;
  const along = (SHORE.x - pos[0]) * Math.sin(yaw) - (SHORE.z - pos[2]) * Math.cos(yaw);
  const x = pos[0] + along * Math.sin(yaw), z = pos[2] - along * Math.cos(yaw);
  assert.ok(shoreDistance(x, z) < SHORE.radius);
  assert.ok(Math.hypot(x, z) < lake.radius);
  assert.ok(Math.hypot(SHORE.x, SHORE.z) + SHORE.radius < lake.radius);
  assert.ok(along / WALK >= 20 && along / WALK <= 40);
});

test('free bike accelerates, follows steering and stops even with throttle held', () => {
  const p = new Player(), camera = new ChaseCamera();
  p.spawn([0, 0, 0], 0, flat, 'bike');
  camera.snap(p.state, flat.ground);
  const ride = (frames: number, steer: number, brake = false) => {
    const input: InputState = { ...idle, move: [steer, brake ? 0 : 1], throttle: 1, brake };
    for (let i = 0; i < frames; i++) {
      p.update(1 / 60, input, flat);
      camera.update(1 / 60, p.state, input, flat.ground);
    }
  };
  ride(120, 0);
  const speed = p.state.speed;
  ride(24, 1);
  const yaw = p.state.yaw, lag = Math.abs(yaw - camera.yaw);
  ride(75, 0, true);
  console.log('bike test', { speed, yaw, lag, afterBraking: p.state.speed });
  assert.ok(speed > 5);
  assert.ok(yaw > 0.44 && lag < 0.15);
  assert.ok(p.state.speed < 0.05);
});

test('rolling backwards on a hill keeps the camera behind the bars', () => {
  const hill: World3 = { ...flat, ground: { groundAt: (_, z) => -0.25 * z, normalAt: () => [0, 0.97, 0.243] } };
  const p = new Player(), camera = new ChaseCamera();
  p.spawn([0, 0, 0], 0, hill, 'bike');
  camera.snap(p.state, hill.ground);
  for (let i = 0; i < 150; i++) {
    p.update(1 / 60, idle, hill);
    camera.update(1 / 60, p.state, idle, hill.ground);
  }
  assert.ok(p.state.vel[2] > 2);
  assert.ok(Math.abs(camera.yaw) < 0.05);
});

test('joining the ridge from the hut does not produce a launch velocity', () => {
  const trails = new TrailIndex(JSON.parse(readFileSync('public/journey/game.json', 'utf8')));
  const w: World3 = { ...flat, trails };
  const p = new Player();
  p.spawn([2242, 0, -9996], 0, w);
  p.update(1 / 120, { ...idle, interact: true }, w);
  assert.equal(p.state.activity, 'climb');
  assert.equal(p.state.speed, 0);
  assert.ok(p.state.pos[2] < -10000);
});

test('a reader interrupts only a first discovery at walking pace', () => {
  const seen = new Set(['stellisee']);
  const walker = { activity: 'foot', speed: 2.6, grounded: true } as const;
  assert.equal(shouldAutoRead('stellisee', seen, walker), false);
  assert.equal(shouldAutoRead('hut', seen, walker), true);
  assert.equal(shouldAutoRead('hut', seen, { ...walker, speed: 7 }), false);
  assert.equal(shouldAutoRead('hut', seen, { ...walker, grounded: false }), false);
  assert.equal(shouldAutoRead('hut', seen, { ...walker, activity: 'bike' }), false);
});

for (const activity of ['bike', 'ski'] as const) {
  test(activity + ' sustains speed on flats, clears a hop and brakes', () => {
    const w: World3 = { ...flat, season: activity === 'ski' ? 'winter' : 'summer' };
    const p = new Player();
    p.spawn([0, 0, 0], 0, w, activity);
    const push: InputState = { ...idle, move: [0, 1] };
    for (let i = 0; i < 360; i++) p.update(1 / 60, push, w);
    console.log(activity, 'flat km/h', p.state.speed * 3.6);
    assert.ok(p.state.speed > 10);
    let height = 0;
    for (let i = 0; i < 90; i++) {
      p.update(1 / 60, { ...idle, jump: i === 0 }, w);
      height = Math.max(p.state.pos[1], height);
    }
    assert.ok(height > 1 && p.state.grounded && !p.state.pose.crash);
    for (let i = 0; i < 130; i++) p.update(1 / 60, { ...idle, brake: true }, w);
    assert.ok(p.state.speed < 0.2);
  });
}

test('summit launch, cut, redeploy, equip skis and reopen in one descent', () => {
  const p = new Player();
  const w: World3 = { ...flat, season: 'winter' };
  p.spawn([0, 0, 0], 0, w);
  p.launchSummit(w);
  const press = (action: Partial<InputState>) => p.update(1 / 60, { ...idle, ...action }, w);
  for (let i = 0; i < 60; i++) press({ move: [0, 1] });
  assert.ok(p.state.speed > 26);
  press({ interact: true });
  assert.equal(p.state.pose.wing?.open, 0);
  for (let i = 0; i < 30; i++) press({});
  assert.ok(p.state.vel[1] < -10);
  press({ interact: true });
  assert.equal(p.state.pose.wing?.open, 1);
  const speed = p.state.speed;
  press({ switchActivity: true });
  assert.equal(p.state.activity, 'ski');
  assert.ok(Math.abs(p.state.speed - speed) < 1);
  press({ interact: true });
  assert.equal(p.state.activity, 'glide');
  assert.ok(!p.state.grounded);
});

for (const activity of ['ski', 'bike'] as const) {
  test(activity + ' launches off the lake pad and chains two tricks without steering the camera', () => {
    const w: World3 = { ...flat, season: activity === 'ski' ? 'winter' : 'summer' };
    const p = new Player();
    p.spawn([3.2, 0, 1.3], .408, w, activity);
    let air = 0, peak = 0;
    for (let i = 0; i < 480; i++) {
      p.update(1 / 60, { ...idle, move: [0, 1], trick: air === 1 ? 'spin' : air === 35 ? 'flip' : undefined }, w);
      if (!p.state.grounded) air++;
      else if (air) break;
      peak = Math.max(peak, p.state.pos[1]);
      assert.ok(Math.abs(p.state.yaw - .408) < .01);
    }
    assert.ok(peak > 1.9);
    assert.match(p.state.prompt?.label ?? '', /Landed.*×2/);
  });
}

test('starting a flip just before landing causes a crash', () => {
  const p = new Player();
  p.spawn([0, 0, 0], 0, flat, 'bike');
  for (let i = 0; i < 64; i++) p.update(1 / 60, { ...idle, jump: i === 0, trick: i === 48 ? 'flip' : undefined }, flat);
  assert.ok(p.state.pose.crash > 0);
});


test('every park lip launches in the marked direction only, including at a shallow approach', () => {
  for (const line of LINES) for (const lip of line.jumps) {
    const s = Math.sin(lip.yaw), c = Math.cos(lip.yaw);
    const x = lip.x - .04*s, z = lip.z + .04*c;
    assert.equal(hitsLip([x, 0, z], [16*s + 3*c, 0, -16*c + 3*s], 1/120), lip);
    assert.equal(hitsLip([x, 0, z], [-16*s, 0, 16*c], 1/120), undefined);
    assert.equal(hitsLip([x + 5*c, 0, z + 5*s], [16*s, 0, -16*c], 1/120), undefined);
  }
});

test('a completed park landing reports its jump and number of tricks once', () => {
  const line = LINES[2], p = new Player();
  const landed: number[] = [];
  p.onLanding = (lip, moves) => { assert.equal(lip, line.jumps[0]); landed.push(moves); };
  p.spawn([line.x, 0, line.z], line.yaw, flat, 'bike');
  let air = 0;
  for (let i = 0; i < 480; i++) {
    p.update(1/60, { ...idle, move: [0, 1], trick: air === 2 ? 'spin' : air === 40 ? 'flip' : undefined }, flat);
    if (!p.state.grounded) air++;
  }
  assert.deepEqual(landed, [2]);
});


test('held tricks chain, reverse on input and release without another rotation', () => {
  const p = new Player(), line = LINES[2];
  p.spawn([line.x, 0, line.z], line.yaw, flat, 'bike');
  for (let i = 0; i < 400 && p.state.grounded; i++) p.update(1/60, { ...idle, move: [0,1] }, flat);
  assert.ok(!p.state.grounded);
  for (let i = 0; i < 20; i++) p.update(1/60, { ...idle, heldTrick: 'spin', move: [1,0] }, flat);
  assert.ok((p.state.pose.spin ?? 0) < 0);
  for (let i = 0; i < 30; i++) p.update(1/60, { ...idle, heldTrick: 'flip', brake: true }, flat);
  assert.ok((p.state.pose.flip ?? 0) < 0);
  for (let i = 0; i < 65; i++) p.update(1/60, idle, flat);
  assert.match(p.state.prompt?.label ?? '', /Landed.*Frontflip ×2/);
});

for (const sport of ['ski', 'bike'] as const) {
  test(sport + ' carries momentum into a glide on a steep unmarked ridge only', () => {
    for (const grade of [0, .4]) {
      const world: World3 = { ...flat, season: sport === 'ski' ? 'winter' : 'summer',
        ground: { groundAt: (_, z) => z*grade, normalAt: () => [0, 1, -grade] } };
      const p = new Player();
      p.spawn([0, 0, 0], 0, world, sport);
      for (let i = 0; i < 145; i++) p.update(1/60, { ...idle, move: [0,1] }, world);
      const speed = p.state.speed;
      assert.ok(speed > 9);
      assert.equal(p.state.prompt?.label === 'Glide off ridge', grade > 0);
      p.update(1/60, { ...idle, interact: true }, world);
      assert.equal(p.state.activity, grade ? 'glide' : sport);
      assert.ok(p.state.speed > .85*speed);
    }
  });
}

for (const fps of [30, 60, 120]) {
  test('wing dive, turn and freefall stay framed at ' + fps + ' fps', () => {
    const p = new Player(), camera = new ChaseCamera();
    p.spawn([0, 0, 0], 0, flat);
    p.launchSummit(flat);
    const w: World3 = { ...flat, season: 'winter', ground: { ...flat.ground, groundAt: () => -1200 } };
    camera.snap(p.state, w.ground);
    for (let i = 0; i < fps * 8; i++) {
      const t = i / fps;
      const input: InputState = { ...idle, boost: t >= 1 && t < 4, interact: t === 5,
        move: [t > 2 && t < 4 ? -1 : 0, 1] };
      p.update(1/fps, input, w);
      const view = camera.update(1/fps, p.state, input, w.ground);
      const delta = p.state.pos.map((x, j) => x + (j === 1 ? 1 : 0) - view.pos[j]);
      const dot = delta.reduce((sum, x, j) => sum + x * view.dir[j], 0);
      const angle = Math.acos(dot / Math.hypot(...delta));
      if (t >= 2 && t < 4) {
        assert.ok(view.dir[1] < -.4, 'look down the descent');
        assert.ok(angle < view.fovY * .18, 'keep pilot near centre at ' + t);
      }
      assert.ok(angle < view.fovY * .42, 'frame fraction ' + angle/view.fovY + ' at ' + t);
    }
    assert.equal(p.state.pose.wing?.diving, true);
  });
}

for (const diving of [false, true]) {
  test('winter gear checks for keyboard and HUD during ' + (diving ? 'freefall' : 'glide'), () => {
    for (const keyboard of [false, true]) {
      const p = new Player();
      const winter: World3 = { ...flat, season: 'winter' };
      p.spawn([0, 0, 0], 0, winter);
      p.launchSummit(winter);
      const high: World3 = { ...winter, ground: { ...flat.ground, groundAt: () => -10 } };
      p.update(1/60, { ...idle, interact: diving }, high);
      assert.equal(p.state.pose.wing?.diving, diving);
      const equip = (world: World3) => {
        p.setActivity('bike', world);
        assert.equal(p.state.activity, 'glide');
        assert.equal(p.state.can.bike, false);
        if (keyboard) p.update(1/60, { ...idle, switchActivity: true }, world);
        else p.setActivity('ski', world);
      };
      equip(high);
      assert.equal(p.state.activity, 'glide');
      assert.equal(p.state.can.ski, false);
      equip(winter);
      assert.equal(p.state.activity, 'ski');
    }
  });
}

test('summer still supports the bike and hides skis in flight', () => {
  const p = new Player();
  p.spawn([0, 0, 0], 0, flat);
  p.launchSummit(flat);
  p.setActivity('ski', flat);
  assert.equal(p.state.activity, 'glide');
  assert.equal(p.state.can.ski, false);
  p.setActivity('bike', flat);
  assert.equal(p.state.activity, 'bike');
});

test('winter dive carries momentum onto skis automatically or with Q on approach', () => {
  const w: World3 = { ...flat, season: 'winter' };
  for (const manual of [true, false]) {
    const p = new Player();
    p.spawn([0,0,0], 0, w);
    p.launchSummit(w);
    for (let i = 0; i < 120; i++) {
      p.update(1/60, { ...idle, boost: true, move: [0,1], switchActivity: manual && i === 45 }, w);
      assert.equal(p.state.pose.crash, 0);
    }
    assert.equal(p.state.activity, 'ski');
    assert.ok(p.state.grounded && p.state.speed > 12);
    assert.equal(p.state.pose.wing, undefined);
  }
});

test('unopened freefall crashes once, then recovers nearby on skis', () => {
  const w: World3 = { ...flat, season: 'winter' };
  const p = new Player();
  p.spawn([0,0,0], 0, w);
  p.launchSummit(w);
  let crashes = 0;
  for (let i = 0; i < 360; i++) {
    const was = p.state.pose.crash;
    p.update(1/60, { ...idle, interact: i === 0 }, w);
    if (!was && p.state.pose.crash) crashes++;
  }
  assert.equal(crashes, 1);
  assert.equal(p.state.activity, 'ski');
  assert.ok(p.state.grounded && !p.state.pose.crash);
});

test('roof hit recovers clear of the building with no stale wing action', () => {
  const w: World3 = { ...flat, season: 'winter', obstacles: {
    roofAt: (_, z) => z < -5 && z > -16 ? 12 : null,
    resolve: (x, z) => ({ x, z, nx: 0, nz: 0, hit: z < -5 && z > -16 }),
  } };
  const p = new Player();
  p.spawn([0,0,0], 0, w);
  p.launchSummit(w);
  let recovered = false;
  for (let i = 0; i < 210; i++) {
    p.update(1/60, { ...idle, boost: true }, w);
    if (p.state.pose.crash) {
      assert.equal(p.state.prompt?.key, '');
      assert.ok(!p.state.pose.wing);
      recovered = true;
    }
  }
  assert.ok(recovered);
  assert.equal(p.state.activity, 'ski');
  assert.ok(!p.state.pose.crash && p.state.grounded);
  assert.equal(w.obstacles?.roofAt(p.state.pos[0], p.state.pos[2]), null);
});

test('recovery holds a steep slope until push-off, including after reset', () => {
  const w: World3 = { ...flat, season: 'winter', ground: {
    groundAt: (_, z) => z * .45, normalAt: () => [0, .912, -.41],
  } };
  const p = new Player();
  p.spawn([0,0,0], 0, w);
  p.launchSummit(w);
  for (let i = 0; i < 90; i++) p.update(.1, { ...idle, interact: i === 0 }, w);
  assert.equal(p.state.activity, 'ski');
  const start = [...p.state.pos];
  for (let i = 0; i < 200; i++) p.update(1/30, { ...idle, move: [1,0], boost: true }, w);
  assert.deepEqual(p.state.pos, start);
  assert.equal(p.state.prompt?.key, 'W');
  for (let i = 0; i < 50; i++) p.update(1/60, { ...idle, move: [0,1] }, w);
  assert.ok(p.state.speed > 3);
  p.update(1/30, { ...idle, reset: true }, w);
  for (let i = 0; i < 100; i++) p.update(1/30, idle, w);
  assert.deepEqual(p.state.pos, start);
  assert.equal(p.state.speed, 0);
});

test('manual rotations leave travel alone and level out on release in both sports', () => {
  for (const activity of ['ski','bike'] as const) {
    const world: World3 = { ...flat, season: activity === 'ski' ? 'winter' : 'summer' };
    for (const [x,y] of [[1,0],[-1,0],[0,1],[0,-1],[1,-1],[-1,1]]) {
      const p = new Player();
      p.spawn([0,0,0],0,world,activity);
      for (let i=0; i<75; i++) {
        const rotate = i > 3 && i < 25;
        p.update(1/60, { ...idle, jump: i === 0, move: [rotate ? x : 0,1],
          rotation: rotate ? [x,y] : [0,0], style: rotate ? 'tuck' : undefined }, world);
        if (i === 12) {
          const pose = p.state.pose;
          assert.equal(Math.sign((x ? pose.spin : pose.flip) ?? 0), -(x || y));
          assert.equal(!!pose.cork, !!(x && y));
          assert.equal(pose.style,'tuck');
        }
        assert.equal(p.state.yaw,0);
        assert.equal(p.state.pose.crash,0);
      }
      assert.match(p.state.prompt?.label ?? '', /Landed/);
    }
  }
});

test('holding forward on the ground does not start a flip over a bump', () => {
  const p = new Player();
  p.spawn([0,0,0],0,flat,'bike');
  for (let i=0; i<100; i++) {
    p.update(1/60, { ...idle, jump: i === 15, move: [0,1], rotation: [0,1] }, flat);
    assert.equal(p.state.pose.flip,0);
  }
});

test('a tree blocks the run-in but a jump can clear its crown', () => {
  const forest = new WorldObstacles(null, new Buildings([], () => 0), [[0,0,0,6]]);
  assert.ok(forest.resolve(.5,0,.45,3).hit);
  assert.ok(!forest.resolve(.5,0,.45,7).hit);
});

test('straight drops of ten metres ride out while extreme flat impacts still bail', () => {
  for (const sport of ['bike','ski'] as const) for (const drop of [10,30]) {
    const p = new Player();
    const w: World3 = { ...flat, season: sport === 'ski' ? 'winter' : 'summer',
      ground: { ...flat.ground, groundAt: (_,z) => z < -15 ? -drop : 0 } };
    p.spawn([0,0,0],0,w,sport);
    let crashed = false;
    for (let i=0; i<360; i++) {
      p.update(1/60,{ ...idle, move: [0,1] },w);
      if (p.state.pose.crash) { crashed = true; break; }
    }
    assert.equal(crashed,drop === 30);
    if (!crashed) assert.equal(p.state.pos[1], -drop);
  }
});

test('Space needs a fresh press for grabs and a grabbed rodeo lands upright', () => {
  for (const sport of ['ski','bike'] as const) {
    const w: World3 = { ...flat, season: sport === 'ski' ? 'winter' : 'summer' };
    const p = new Player();
    p.spawn([0,0,0],0,w,sport);
    let last: string | undefined;
    for (let jump=0; jump<5; jump++) {
      for (let i=0; i<75; i++) {
        p.update(1/60, { ...idle, jump: i < 5 || i === 9 || (jump%2 === 1 && i>9 && i<59),
          rotation: i>2 && i<24 ? [-1,-1] : [0,0] },w);
        const pose = p.state.pose;
        if (i<9) assert.equal(pose.grab,undefined);
        if (i===20) {
          assert.ok(pose.grab && pose.cork);
          assert.notEqual(pose.grab,last);
          assert.equal(pose.grabWeight,1);
          last = pose.grab;
        }
        if (i===42) assert.equal(!!pose.grab,jump%2===1);
        if (p.state.grounded) assert.equal(pose.grabWeight,0);
        assert.equal(pose.crash,0);
      }
      assert.equal(p.state.prompt?.label,'Landed · Rodeo 360 + '+last);
    }
  }
});
