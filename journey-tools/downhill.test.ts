import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { Run } from '../src/game/downhill/Run';
import { GATES, JUMPS, LENGTH, SPLIT, direction, turn } from '../src/game/downhill/course';
import { makeTrack } from '../src/game/downhill/Track';
import type { InputState } from '../src/game/types';

const input: InputState = {
  move: [0, 1], boost: false, brake: false, jump: false, interact: false,
  switchActivity: false, map: false, back: false, reset: false, look: [0, 0], source: 'keyboard',
};

function ride(hz: number, steer = true, pop = false, bypass = false) {
  const run = new Run();
  let landings = 0;
  for (let frame = 0; frame < hz * 95 && run.phase !== 'finished' && run.phase !== 'crashed'; frame++) {
    const high = bypass && run.d > SPLIT[0] - 65 && run.d < SPLIT[1];
    const gap = (high ? 3 : GATES[run.gate]?.[1] ?? 0) - run.lane;
    // A simulated stick rider aims for the next gate and looks into the bend.
    const slip = Math.sin(run.pose.yaw - direction(run.d));
    const stick = gap * .45 - slip * 3 + turn(run.d+5) * run.speed * .75;
    const air = run.air;
    run.update(1 / hz, {
      ...input, move: [steer ? Math.max(-1, Math.min(1, stick)) : 0, 1],
      jump: pop && JUMPS.some(x => x > run.d && x - run.d < 4),
    });
    if (air && !run.air) landings++;
    if (run.d > SPLIT[0] + 10 && run.d < SPLIT[1] - 10 && steer) {
      assert.ok(high ? run.lane > 1.5 : run.lane < -1.5);
    }
    assert.ok(run.air < 6 && run.view(false).dir.every(Number.isFinite));
  }
  if (!steer) return { run, landings };
  assert.equal(run.d, LENGTH);
  assert.equal(run.phase, 'finished');
  assert.equal(run.gate, GATES.length);
  const time = run.elapsed;
  run.update(.1, input);
  assert.equal(run.elapsed, time);
  return { run, landings };
}

test('fixed-step time trial is consistent across display rates', () => {
  const baseline = ride(60, false).run;
  assert.ok(baseline.phase === 'crashed' && baseline.d < GATES[2][0]);
  for (const hz of [30, 120, 144]) {
    const other = ride(hz, false).run;
    assert.equal(other.d, baseline.d);
    assert.ok(Math.abs(ride(hz).run.elapsed - ride(60).run.elapsed) < .2);
  }
});

test('a wipeout stops racing until the tumble has played', () => {
  const { run } = ride(60, false);
  const d = run.d;
  assert.equal(run.pose.crash, 1);
  assert.equal(run.restartDue, false);
  for (let i=0; i<80; i++) run.update(1/60, input);
  assert.equal(run.d, d);
  assert.equal(run.restartDue, true);
  assert.equal(run.record, false);
});

test('riding straight into the fork divider causes a crash', () => {
  const run = new Run();
  run.d = SPLIT[0] - .01;
  run.pose.yaw = direction(run.d);
  run.update(.1, input);
  assert.equal(run.message, 'Rock strike');
});

test('a full chain and timed pops reward a clean line, either branch finishes', () => {
  const normal = ride(60, true);
  const fast = ride(60, true, true);
  const high = ride(60, true, false, true);
  assert.equal(normal.landings, 4);
  assert.equal(high.landings, 3);
  assert.equal(fast.landings, 4);
  assert.equal(normal.run.longest, GATES.length);
  assert.ok(fast.run.airtime > normal.run.airtime);
  assert.ok(fast.run.elapsed < normal.run.elapsed);
  assert.ok(normal.run.elapsed < high.run.elapsed);
});

test('staging and pause freeze the clock and braking is reversible', () => {
  const r = new Run();
  r.update(.1, { ...input, move: [1, 0] });
  assert.equal(r.d, 0);
  r.update(.1, input);
  r.phase = 'paused';
  const elapsed = r.elapsed;
  r.update(.1, input);
  assert.equal(r.elapsed, elapsed);
  r.phase = 'riding';
  for (let i = 0; i < 20; i++) r.update(.1, { ...input, brake: true });
  assert.equal(r.speed, 0);
  r.update(.1, input);
  assert.ok(r.speed > 0);
});

test('trail triangles only connect adjacent rows, never roadside markers', () => {
  const track = makeTrack();
  const idx = track.geometry.index!, uv = track.geometry.getAttribute('uv');
  const paint = track.geometry.getAttribute('aPaint');
  for (let i = 0; i < idx.count; i += 3) {
    const a = idx.getX(i);
    if (paint.getX(a)) continue;
    for (const b of [idx.getX(i+1), idx.getX(i+2)]) {
      assert.equal(paint.getX(b), 0);
      assert.ok(Math.abs(uv.getY(a) - uv.getY(b)) <= 1);
    }
  }
  track.geometry.dispose();
  track.material.dispose();
});
