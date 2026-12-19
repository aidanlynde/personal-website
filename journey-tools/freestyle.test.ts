// Replay the real mountain offline. The rendered scene can still differ while chunks stream in.
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { LINES, PARK, rampHeight, type Lip } from '../src/game/jumps';
import { Player } from '../src/game/player/Player';
import { TrailIndex } from '../src/game/trails/TrailIndex';
import { Buildings } from '../src/game/trails/geom';
import { WorldObstacles } from '../src/game/trails/Obstacles';
import type { GameData, Ground, InputState, World3 } from '../src/game/types';

const root = 'public/journey/';
const read = (file: string) => JSON.parse(readFileSync(root + file + '.json', 'utf8'));

// Decode only the 4 m chunks around these lines. The apron and triangle diagonal
// match PlayTerrain.heightAt. These runs are far from the play boundary blend.
async function terrain(): Promise<Ground> {
  const { rect, chunk, cell, heights } = read('play/index');
  const tiles = new Map<string, Buffer>();
  const key = (x: number, z: number) =>
    Math.floor((x - rect.minX) / chunk) + '_' + Math.floor((z - rect.minZ) / chunk);
  const keys = new Set<string>();
  for (const line of LINES) {
    for (let d = -64; d <= 480; d += 32) for (let r = -96; r <= 96; r += 32) {
      const p = line.point(d, r);
      keys.add(key(p.x, p.z));
    }
  }
  await Promise.all([...keys].map(async k => {
    const bytes = await sharp(root + 'play/h_' + k + '.png').removeAlpha().raw().toBuffer();
    tiles.set(k, bytes);
  }));
  function groundAt(x: number, z: number) {
    const bytes = tiles.get(key(x, z));
    assert.ok(bytes, 'Missing play tile at ' + [x, z]);
    const u = ((x - rect.minX) % chunk) / cell, v = ((z - rect.minZ) % chunk) / cell;
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
    const n = heights.n, start = (j + heights.apron) * n + i + heights.apron;
    const h = (offset: number) => bytes.readUInt16BE((start + offset) * 3) / 16 - 1800;
    return a + b < 1
      ? h(0) * (1-a-b) + h(1) * a + h(n) * b
      : h(n+1) * (a+b-1) + h(n) * (1-a) + h(1) * (1-b);
  }
  return { groundAt: (x, z) => groundAt(x,z) + rampHeight(x,z), normalAt(x, z) {
    const dx = groundAt(x-1.5, z) - groundAt(x+1.5, z);
    const dz = groundAt(x, z-1.5) - groundAt(x, z+1.5);
    const length = Math.hypot(dx, 3, dz);
    return [dx / length, 3 / length, dz / length];
  } };
}

test('every mountain jump has a rideable approach and a clean backflip landing', async () => {
  const ground = await terrain();
  const data: GameData = read('game');
  const buildings = new Buildings(read('osm').buildings, ground.groundAt);
  const trails = new TrailIndex(data, { buildings, groundAt: ground.groundAt });
  const obstacles = new WorldObstacles(data, buildings, read('route').trees);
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
