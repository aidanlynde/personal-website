import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { Player } from '../src/game/player/Player';
import { stationSpawn } from '../src/game/stations';
import { Buildings } from '../src/game/trails/geom';
import { WorldObstacles } from '../src/game/trails/Obstacles';
import { TrailIndex } from '../src/game/trails/TrailIndex';
import type { GameData, Ground, World3 } from '../src/game/types';

test('open lift stations have clear approaches and offer the chosen lift at shared bases', () => {
  const read = (name: string) => JSON.parse(readFileSync('public/journey/'+name+'.json','utf8'));
  const data: GameData = read('game');
  const ground: Ground = { groundAt: () => 0, normalAt: () => [0,1,0] };
  const buildings = new Buildings(read('osm').buildings, ground.groundAt);
  const obstacles = new WorldObstacles(data,buildings,read('route').trees);
  const trails = new TrailIndex(data, { buildings, groundAt: ground.groundAt });
  for (const lift of data.lifts) for (const season of lift.seasons) {
    obstacles.season = season;
    const world: World3 = { season, obstacles, ground, trails, time: 0 };
    for (const end of ['bottom','top'] as const) {
      const {pos,yaw} = stationSpawn(lift,end,obstacles);
      const label = lift.name+' '+season+' '+end;
      assert.equal(obstacles.resolve(pos[0],pos[2],.6).hit,false,label);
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
