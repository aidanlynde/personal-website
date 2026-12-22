// Replay the real mountain offline. The rendered scene can still differ while chunks stream in.
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { terrain } from './playGround';
import { RAILS, offset } from '../src/game/features';
import { LINKS, ROCKS, LINES, MEADOW_FLOW, PARK, type Lip } from '../src/game/jumps';
import { HORNLI, SUMMIT_YAW } from '../src/game/hornli';
import { ChaseCamera } from '../src/game/camera';
import { Player } from '../src/game/player/Player';
import { TrailIndex } from '../src/game/trails/TrailIndex';
import { Buildings } from '../src/game/trails/geom';
import { WorldObstacles } from '../src/game/trails/Obstacles';
import type { GameData, InputState, World3 } from '../src/game/types';

const root = 'public/journey/';
const read = (file: string) => JSON.parse(readFileSync(root + file + '.json', 'utf8'));

test('every mountain jump has a rideable approach and a clean backflip landing', async () => {
  const ground = await terrain();
  const data: GameData = read('game');
  const buildings = new Buildings(read('osm').buildings, ground.groundAt);
  const trails = new TrailIndex(data, { buildings, groundAt: ground.groundAt });
  const obstacles = new WorldObstacles(data, buildings, read('route').trees, trails);
  for (const season of ['winter', 'summer'] as const) {
    obstacles.season = season;
    const world: World3 = { ground, trails, obstacles, season, time: 0 };
    // Carry the speed from preceding jumps. A 38 m test approach alone can
    // miss a hard landing several metres further down the slope.
    for (const line of LINES) for (const boost of [false, true]) {
      const player = new Player();
      player.spawn([line.x, 0, line.z], line.yaw, world, season === 'winter' ? 'ski' : 'bike');
      const label = [line.name, season, boost ? 'tuck' : 'normal'].join(' ');
      let distance = 0, landed = 0;
      player.onLanding = () => { landed++; };
      for (let frame = 0; frame < 2400 && distance < 405; frame++) {
        player.update(1/60, {
          move: [0, 1], look: [0, 0], throttle: 1, boost, brake: false, jump: false, interact: false,
          switchActivity: false, back: false, reset: false, map: false, source: 'keyboard',
        }, world);
        const [x, , z] = player.state.pos;
        distance = (x-line.x)*Math.sin(line.yaw) - (z-line.z)*Math.cos(line.yaw);
        assert.equal(player.state.pose.crash, 0, label);
      }
      assert.ok(distance >= 405 && landed >= 2, label);
    }
    for (const lip of PARK) for (const boost of [false, true]) {
      const player = new Player();
      const label = [season, lip.x, lip.z, boost ? 'tuck' : 'normal'].join(' ');
      const input: InputState = {
        move: [0, 1], look: [0, 0], throttle: 1, boost, brake: false, jump: false, interact: false,
        switchActivity: false, back: false, reset: false, map: false, source: 'keyboard',
      };
      const landings: Lip[] = [];
      player.onLanding = (jump, moves) => {
        assert.equal(moves, 1, label);
        landings.push(jump);
      };
      player.spawn([lip.x - 38*Math.sin(lip.yaw), 0, lip.z + 38*Math.cos(lip.yaw)],
        lip.yaw, world, season === 'winter' ? 'ski' : 'bike');
      let air = 0;
      for (let frame = 0; frame < 500 && !landings.length; frame++) {
        input.trick = air === 4 ? 'flip' : undefined;
        player.update(1/60, input, world);
        air = player.state.grounded ? 0 : air + 1;
        assert.equal(player.state.pose.crash, 0, label);
      }
      assert.equal(landings[0], lip, label);
    }
  }
});

test('summit wing dives reach playable snow on the real Matterhorn', async () => {
  const ground = await terrain(true);
  const data: GameData = read('game');
  const buildings = new Buildings(read('osm').buildings, ground.groundAt);
  const trails = new TrailIndex(data, { buildings, groundAt: ground.groundAt });
  const obstacles = new WorldObstacles(data, buildings, read('route').trees, trails);
  obstacles.season = 'winter';
  const world: World3 = { ground, trails, obstacles, season: 'winter', time: 0 };
  for (const manual of [false, true]) for (const steer of [-1, -.5, 0, .5, 1]) for (const fps of [30, 60, 120]) {
    const p = new Player();
    p.spawn([2498, 0, -11568], 0, world);
    p.launchSummit(world);
    let ride = 0, landing = [0,0];
    const label = (manual ? 'Q' : 'auto') + ' steer ' + steer + ' at ' + fps;
    for (let i = 0; i < 60*fps && ride < fps*4; i++) {
      p.update(1/fps, {
        move: [p.state.activity === 'glide' ? (i < 10*fps ? steer : 1) : 0, 1], look: [0, 0],
        boost: true, brake: false, jump: false, interact: false,
        switchActivity: manual && i > fps && p.state.activity === 'glide' && !!p.state.can.ski,
        back: false, reset: false, map: false, source: 'keyboard',
      }, world);
      const s = p.state;
      assert.ok(s.pos.every(Number.isFinite) && s.vel.every(Number.isFinite), label);
      assert.notEqual(s.activity, 'foot', label);
      if (s.activity === 'ski' && (ride || s.grounded) && !s.pose.crash) {
        if (!ride) landing = [s.pos[0], s.pos[2]];
        ride++;
      }
      if (ride) assert.equal(s.pose.crash, 0, label + ' second impact at ' + ride/fps);
    }
    assert.equal(ride, fps*4, label + ' at ' + p.state.pos);
    assert.ok(p.state.speed > 2, label + ' should ski away');

    p.update(1/fps, { move: [0,0], look: [0,0], boost: false, brake: false, jump: false, interact: false,
      switchActivity: false, back: false, reset: true, map: false, source: 'keyboard' }, world);
    assert.ok(Math.hypot(landing[0] - p.state.pos[0], landing[1] - p.state.pos[2]) < 60, label + ' reset should stay local');
  }

  // Cut the wing immediately above the summit and let the rider fall.
  const rider = new Player();
  rider.spawn([2498, 0, -11568], 0, world);
  rider.launchSummit(world, SUMMIT_YAW);
  const input: InputState = { move: [0,0], look: [0,0], boost: false, brake: false, jump: false,
    interact: false, switchActivity: false, back: false, reset: false, map: false, source: 'keyboard' };
  let crashed = false;
  for (let i = 0; i < 2400 && !rider.atParkStart; i++) {
    rider.update(1/60, { ...input, interact: i === 0 }, world);
    crashed ||= !!rider.state.pose.crash;
  }
  assert.ok(crashed && rider.atParkStart);
  assert.equal(rider.state.yaw, MEADOW_FLOW.yaw);
  assert.match(rider.state.prompt?.label ?? '', /Meadow Flow/);
  let landed: Lip | undefined;
  rider.onLanding = lip => { landed = lip; };
  for (let i = 0; i < 600 && !landed; i++) {
    rider.update(1/60, { ...input, move: [0,1] }, world);
    assert.equal(rider.state.pose.crash, 0);
  }
  assert.equal(landed, MEADOW_FLOW.jumps[0]);
});

// Test-only steering. The game itself only displays bearings on the HUD.
test('fly Hörnli, then carve to the Zermatt checkpoint without a crash or reset', async () => {
  const ground = await terrain('zermatt');
  const data: GameData = read('game');
  const buildings = new Buildings(read('osm').buildings, ground.groundAt);
  const trails = new TrailIndex(data, { buildings, groundAt: ground.groundAt });
  const obstacles = new WorldObstacles(data, buildings, read('route').trees, trails);
  obstacles.season = 'winter';
  const w: World3 = { ground, trails, obstacles, season: 'winter', time: 0 };
  const p = new Player(), camera = new ChaseCamera();
  p.spawn([2498, 0, -11568], 0, w);
  p.launchSummit(w, SUMMIT_YAW);
  const s = p.state, start = s.spawns;
  camera.snap(s, ground);
  let leg = 1, metres = 0;
  for (let frame = 0; frame < 450*60; frame++) {
    const [x,,z] = s.pos, [tx,tz] = HORNLI[leg];
    const flying = s.activity === 'glide';
    const radius = z > -3900 ? 7 : z > -5500 ? 12 : 45;
    if (!flying && Math.hypot(tx-x,tz-z) < radius && ++leg === HORNLI.length) break;
    const error = Math.atan2(tx-x,z-tz) - s.yaw;
    const turn = Math.atan2(Math.sin(error), Math.cos(error)) * Math.max(1.6, s.speed/5);
    const input: InputState = {
      move: [flying ? 0 : Math.max(-1,Math.min(1,turn)), flying || z < -5500 || s.speed < 20 ? 1 : 0],
      boost: flying, brake: s.speed > 14 && z > -5500 && z < -5200,
      interact: false, switchActivity: false, jump: false, back: false, reset: false,
      map: false, look: [0,0], source: 'gamepad',
    };
    p.update(1/60, input, w);
    const view = camera.update(1/60, s, input, ground);
    assert.equal(s.pose.crash, 0, 'impact at ' + s.pos);
    assert.equal(s.spawns, start);
    if (s.activity !== 'ski') continue;
    if (z > -8750 && z < -8200) assert.ok(s.speed > 18, 'lost speed on the Hirli rise');
    if (z > -4000 && z < -3500) assert.ok(s.speed > 16, 'stalled on the runout into town');
    metres += s.speed/60;
    const delta = s.pos.map((v,j) => v + (j === 1 ? 1 : 0) - view.pos[j]);
    const dot = delta.reduce((sum,v,j) => sum + v*view.dir[j], 0);
    assert.ok(dot / Math.hypot(...delta) > Math.cos(view.fovY*.4), 'skier out of frame at ' + s.pos);
  }
  assert.ok(metres > 6000);
  assert.ok(Math.hypot(s.pos[0]-2819, s.pos[2]+3208) < 80, 'missed town at ' + s.pos);
  const [x,,z] = s.pos;
  p.update(1/60, {
    move: [0,0], look: [0,0], source: 'keyboard', reset: true,
    boost: false, brake: false, interact: false, switchActivity: false,
    jump: false, back: false, map: false,
  }, w);
  assert.notEqual(s.spawns, start);
  assert.equal(s.activity, 'ski');
  assert.ok(Math.hypot(s.pos[0]-x,s.pos[2]-z) < 100, 'reset took skier out of town');
});

test('side hits and grinds have clean approaches, pop-offs and landings', async () => {
  const ground = await terrain('lifts');
  const data: GameData = read('game');
  const buildings = new Buildings(read('osm').buildings, ground.groundAt);
  const trails = new TrailIndex(data, { buildings, groundAt: ground.groundAt });
  const obstacles = new WorldObstacles(data, buildings, read('route').trees, trails);
  const failures: string[] = [];
  for (const season of ['winter','summer'] as const) {
    obstacles.season = season;
    const world: World3 = { ground, trails, obstacles, season, time: 0 };
    for (const feature of [...ROCKS, ...RAILS]) {
      const p = new Player(), start = offset(feature,-34);
      p.spawn([start.x,0,start.z], feature.yaw, world, season === 'winter' ? 'ski' : 'bike');
      let frames = 0, air = 0, landed = false, cork = false;
      const linked = 'kind' in feature && LINKS.includes(feature);
      let landedLip = false, grabbed = false;
      p.onLanding = () => { landedLip = true; };
      for (let i=0; i<740; i++) {
        const s = p.state;
        p.update(1/60, {
          move: [0,1], look: [0,0], boost: false, brake: false, jump: (!!s.pose.grind && frames === 18) || air === 8, interact: false,
          switchActivity: false, back: false, reset: false, map: false, source: 'keyboard',
          rotation: air > 2 && air < 26 ? [1,1] : [0,0],
        }, world);
        if (s.pose.grind) frames++;
        if (s.pose.cork) cork = true;
        if (s.pose.grabWeight === 1) grabbed = true;
        if (s.pose.crash) break;
        if (!s.grounded) air++;
        else {
          if (grabbed && cork && air > 25 && (!linked || landedLip)) { landed = true; break; }
          air = 0;
          grabbed = cork = false;
        }
      }
      if (!landed || ('kind' in feature && frames < 18)) failures.push([season,feature.x,frames,air,landedLip,grabbed,cork,p.state.pose.crash,p.state.pos].join(' '));
    }
  }
  assert.deepEqual(failures, []);
});
