import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { SkiTracks } from '../src/game/SkiTracks';
import { Player } from '../src/game/player/Player';
import { newKin, type Ctx } from '../src/game/player/common';
import { stepSki } from '../src/game/player/ski';

test('two ski cuts stay registered across shifts and break over jumps and respawns', () => {
  const tracks = new SkiTracks(), s = new Player().state;
  s.activity = 'ski';
  s.speed = 15;
  s.grounded = true;
  function ride(x: number, z: number) {
    s.pos = [x,0,z];
    tracks.update(s, .5);
  }
  function sample(x: number, z: number) {
    const { data, width } = tracks.texture.image;
    const pixel = (v: number) => Math.floor(v * tracks.rect.z * width);
    return data![pixel(z-tracks.rect.y)*width + pixel(x-tracks.rect.x)];
  }
  ride(100,-100);
  ride(100,-101);
  ride(100,-105);
  ride(100,-110);
  for (const side of [-.16,.16]) assert.ok(sample(100+side,-103) > 140);
  assert.equal(sample(100,-103), 0);
  s.grounded = false;
  ride(100,-111);
  s.grounded = true;
  ride(100,-112);
  assert.equal(sample(100.16,-111), 0);
  s.spawns = 3;
  ride(100,-116);
  assert.equal(sample(100.16,-114), 0);
  ride(104,-113);
  ride(108,-109);
  ride(104,-105);
  ride(100,-101);
  assert.ok(sample(100.16,-103) > 140);
  tracks.clear();
  assert.equal(sample(100.16,-103), 0);
});

test('powder tightens a carve and slows glide compared with wind-scoured snow', () => {
  const c: Ctx = {
    w: { ground: { groundAt: () => 0, normalAt: () => [0,1,0] }, season: 'winter', time: 0, trails: null, obstacles: null },
    here: { surf: 'offpiste', trail: null, waterAhead: false }, hop: false,
    inp: { move: [.8,0], brake: false, boost: false, jump: false, interact: false, switchActivity: false,
      map: false, back: false, reset: false, look: [0,0], source: 'keyboard' },
  };
  function carve(x: number) {
    const k = newKin();
    k.pos[0] = x;
    k.vel[2] = -16;
    for (let i=0; i<48; i++) stepSki(k,1/120,c);
    return k;
  }
  const soft = carve(20), ice = carve(-20);
  assert.ok(soft.snow > .25 && ice.snow < -.25);
  assert.ok(soft.yaw > ice.yaw);
  assert.ok(Math.hypot(...soft.vel) < Math.hypot(...ice.vel));
});
