import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { Vector3 } from 'three';
import { Avatar } from '../src/game/avatar/Avatar';
import { B, ANKLE } from '../src/game/avatar/figure';
import type { Ground } from '../src/game/types';

test('grabbed flips keep a stable contact shadow and room between hips and boots', () => {
  const normal = new Vector3(-.2, 1, .1).normalize();
  const ground: Ground = { groundAt: (x,z) => .2*x - .1*z, normalAt: () => normal.toArray() };
  const avatar = new Avatar(new Vector3(0, 1, 0), { ground });
  const y = ground.groundAt(17,5);
  const shadow = avatar['shadow'].mesh;
  const point = (bone: number, dy = 0, dz = 0) =>
    new Vector3(0, dy, dz).applyMatrix4(avatar['me'].bones[bone].matrixWorld);
  try {
    for (const grab of ['Mute', 'Tail grab', 'Safety'] as const) {
      for (let i = 0; i <= 60; i++) {
        const flip = i*Math.PI/30;
        avatar.update({
          activity: 'ski', pos: [17,y+2,5], yaw: .9, pitch: -.2, roll: 0, speed: 18,
          phase: 0, crouch: 1, steer: 0, brake: 0, airborne: true, crash: 0,
          grab, grabWeight: 1, flip, spin: flip, cork: .8,
        }, 1/60, i/60);
        avatar.object.updateMatrixWorld(true);
        assert.ok(shadow.visible);
        assert.ok(shadow.getWorldPosition(new Vector3()).distanceTo(new Vector3(17,y+.04,5)) < .001);
        assert.ok(new Vector3(0,1,0).applyQuaternion(shadow.quaternion).distanceTo(normal) < .001);
        const hips = point(B.hips).y;
        const feet = [point(B.ftL).y, point(B.ftR).y];
        assert.ok(hips - Math.max(...feet) > .12, grab);
        assert.ok(hips - Math.min(...feet) > .45, grab);
        const hand = point(grab === 'Tail grab' ? B.hR : B.hL);
        const ski = point(grab === 'Safety' ? B.ftL : B.ftR, -ANKLE,
          grab === 'Tail grab' ? .46 : grab === 'Mute' ? -.63 : -.22);
        assert.ok(hand.distanceTo(ski) < .13, grab + ' reach ' + hand.distanceTo(ski));
      }
    }
  } finally {
    avatar.dispose();
  }
});
