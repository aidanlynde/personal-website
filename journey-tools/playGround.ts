import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { LINES, MEADOW_FLOW, rampHeight } from '../src/game/jumps';
import type { Ground } from '../src/game/types';

const root = 'public/journey/';
const read = (file: string) => JSON.parse(readFileSync(root + file + '.json', 'utf8'));

// Decode only the 4 m chunks around these lines. The apron and triangle diagonal
// match PlayTerrain.heightAt. These runs are far from the play boundary blend.
export async function terrain(summit: boolean | 'zermatt' | 'lifts' = false): Promise<Ground> {
  const { rect, chunk, cell, heights, exists } = read('play/index');
  const tiles = new Map<string, Buffer>();
  const key = (x: number, z: number) =>
    Math.floor((x - rect.minX) / chunk) + '_' + Math.floor((z - rect.minZ) / chunk);
  const keys = new Set<string>();
  if (summit === 'lifts') {
    for (let j=0; j<exists.length; j++) for (let i=0;i<exists[j].length;i++)
      if (exists[j][i] === '1') keys.add(i+'_'+j);
  } else if (summit) {
    // A failed summit flight now starts the skier on the first park line.
    for (let d=-32; d<=480; d+=32) {
      const p = MEADOW_FLOW.point(d,0);
      keys.add(key(p.x,p.z));
    }
    for (let i = 8; i < 17; i++) for (let j = 0; j < (summit === 'zermatt' ? 23 : 10); j++) {
      if (exists[j][i] === '1') keys.add(i + '_' + j);
    }
  } else for (const line of LINES) {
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
