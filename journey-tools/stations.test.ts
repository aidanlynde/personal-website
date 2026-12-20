import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { terrain } from './playGround';
import { LiftRide, canRide } from '../src/game/player/lift';
import { Player } from '../src/game/player/Player';
import { mainLifts, stationSpawn } from '../src/game/stations';
import { Buildings } from '../src/game/trails/geom';
import { WorldObstacles } from '../src/game/trails/Obstacles';
import { TrailIndex } from '../src/game/trails/TrailIndex';
import type { GameData, World3 } from '../src/game/types';

test('open lift stations have clear approaches and offer the chosen lift at shared bases', async () => {
  const read = (name: string) => JSON.parse(readFileSync('public/journey/'+name+'.json','utf8'));
  const data: GameData = read('game');
  data.lifts = mainLifts(data.lifts);
  assert.equal(data.lifts.length,8);
  const ground = await terrain('lifts');
  const buildings = new Buildings(read('osm').buildings, ground.groundAt);
  const obstacles = new WorldObstacles(data,buildings,read('route').trees);
  const trails = new TrailIndex(data, { buildings, groundAt: ground.groundAt });
  for (const lift of data.lifts) for (const season of lift.seasons) {
    obstacles.season = season;
    const world: World3 = { season, obstacles, ground, trails, time: 0 };
    for (const end of ['bottom','top'] as const) {
      const {pos,yaw} = stationSpawn(lift,end);
      const label = lift.name+' '+season+' '+end;
      assert.equal(obstacles.resolve(pos[0],pos[2],.6).hit,false,label);
      const [x,,z] = lift[end].pos;
      for (let d=0; d<=30; d++) {
        const t=d/19;
        assert.equal(obstacles.resolve(x+t*(pos[0]-x),z+t*(pos[2]-z),1).hit,false,label+' lane');
      }
      if (!canRide(lift,end,season)) continue;
      for (const fast of [false,true]) {
        const ride = new LiftRide(lift,end,ground);
        let frames = 0;
        do {
          const [u,h,v] = ride.pos();
          const floor = Math.max(ground.groundAt(u,v),obstacles.roofAt(u,v) ?? -Infinity);
          assert.ok(h > floor+1, label+' clearance at '+[u,h,v]);
          assert.ok(++frames < 1800,label+' timeout');
        } while (!ride.step(1/60,fast));
        assert.deepEqual(ride.arrival(),stationSpawn(lift,end === 'top'?'bottom':'top'));
      }
      if (end === 'top') continue;
      const p = new Player();
      p.spawn(pos,yaw,world);
      p.preferredLift = lift.id;
      p.setActivity('lift',world);
      assert.equal(p.state.activity,'lift',label);
      assert.deepEqual(p.state.pose.lift?.kind,lift.type,label);
    }
  }
});
