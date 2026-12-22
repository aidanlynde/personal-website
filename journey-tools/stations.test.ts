import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { terrain } from './playGround';
import { LiftRide, canRide } from '../src/game/player/lift';
import { ChaseCamera } from '../src/game/camera';
import { Player } from '../src/game/player/Player';
import { mainLifts, stationSpawn } from '../src/game/stations';
import { Buildings } from '../src/game/trails/geom';
import { WorldObstacles } from '../src/game/trails/Obstacles';
import { TrailIndex } from '../src/game/trails/TrailIndex';
import type { GameData, InputState, World3 } from '../src/game/types';

const idle: InputState = {
  move: [0, 0], boost: false, brake: false, jump: false, interact: false,
  switchActivity: false, map: false, back: false, reset: false, look: [0, 0], source: 'keyboard',
};

test('open lift stations have clear approaches and offer the chosen lift at shared bases', async () => {
  const read = (name: string) => JSON.parse(readFileSync('public/journey/'+name+'.json','utf8'));
  const data: GameData = read('game');
  data.lifts = mainLifts(data.lifts);
  assert.equal(data.lifts.length,8);
  const ground = await terrain('lifts');
  const buildings = new Buildings(read('osm').buildings, ground.groundAt);
  const trails = new TrailIndex(data, { buildings, groundAt: ground.groundAt });
  const obstacles = new WorldObstacles(data,buildings,read('route').trees,trails);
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
          const near = Math.min(...[lift.bottom,lift.top].map(st => Math.hypot(u-st.pos[0],v-st.pos[2])));
          assert.ok(h > floor+(near < 6 ? .05 : 1), label+' clearance at '+[u,h,v]);
          assert.ok(++frames < 1800,label+' timeout');
        } while (!ride.step(1/60,fast));
        assert.deepEqual(ride.arrival(),stationSpawn(lift,end === 'top'?'bottom':'top'));
      }

      const p = new Player();
      p.spawn(pos,yaw,world);
      p.preferredLift = lift.id;
      const camera = new ChaseCamera();
      camera.snap(p.state,ground);
      const spawns = p.state.spawns;
      p.setActivity('lift',world);
      assert.equal(p.state.pos[0],pos[0],label+' no boarding jump');
      assert.equal(p.state.activity,'lift',label);
      assert.deepEqual(p.state.pose.lift?.kind,lift.type,label);
      const input = {...idle,jump:true};
      let sawSeat = false, sawExit = false;
      for (let frame=0;frame<1200;frame++) {
        const prev = p.state.pos;
        p.update(1/60,input,world);
        const view = camera.update(1/60,p.state,input,ground);
        const pose = p.state.pose.lift;
        if (pose?.seated === 1) sawSeat = true;
        else if (sawSeat && pose) sawExit = true;
        if (pose?.seated !== 1) {
          assert.ok(Math.hypot(...p.state.pos.map((v,i)=>v-prev[i])) < .5,label+' step');
          assert.ok(Math.hypot(...view.pos.map((v,i)=>v-p.state.pos[i])) < 12,label+' framing');
        }
        if (!pose) break;
      }
      assert.ok(sawSeat && sawExit && !p.state.pose.lift,label+' complete');
      assert.equal(p.state.spawns,spawns,label+' camera stays live');
    }
  }
});
