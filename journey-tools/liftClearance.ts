// Rebuild the clearance profile after changing a station or the terrain.
// Run with the same TypeScript compilation as check-game.sh, then execute
// the emitted liftClearance.js from the repository root.
import { readFileSync, writeFileSync } from 'node:fs';
import { terrain } from './playGround';
import { mainLifts } from '../src/game/stations';
import { Buildings } from '../src/game/trails/geom';
import { WorldObstacles } from '../src/game/trails/Obstacles';

async function bake() {
  const g = (await terrain('lifts')).groundAt;
  const read = (file:string) => JSON.parse(readFileSync('public/journey/'+file+'.json','utf8'));
  const data = read('game');
  const ob = new WorldObstacles(data,new Buildings(read('osm').buildings,g),[]);
  const profiles: Record<number,number[]> = {};
  for (const lift of mainLifts(data.lifts, false)) {
    const line = lift.line, a = line[0], b = line[line.length-1];
    const yaw = Math.atan2(b[0]-a[0],a[2]-b[2]);
    const heights = line.map(p => p[1]);
    const distance = [0];
    for (let i=1;i<line.length;i++) {
      const [x,y,z] = line[i-1], [u,h,v] = line[i];
      const span = Math.hypot(u-x,v-z);
      distance.push(distance[i-1]+span);
      let raise = 0;
      for (let j=0;j<=Math.ceil(span);j++) for (const offset of [0,lift.type==='cable_car'?7:4]) {
        const t = j/Math.ceil(span);
        const px = x+(u-x)*t+Math.cos(yaw)*offset, pz = z+(v-z)*t+Math.sin(yaw)*offset;
        const floor = Math.max(g(px,pz), ob.roofAt(px,pz) ?? -Infinity);
        raise = Math.max(raise, floor+9-y-(h-y)*t);
      }
      heights[i-1] = Math.max(heights[i-1], y+raise);
      heights[i] = Math.max(heights[i],h+raise);
    }
    // Spread local corrections along the cable so a rooftop never creates a vertical step.
    profiles[lift.id] = line.map((p,i) => Math.ceil(10*(p[1]+Math.max(...heights.map((h,j) =>
      h-line[j][1]-.18*Math.abs(distance[i]-distance[j])))))/10);
  }
  writeFileSync('src/game/cableHeights.json', JSON.stringify(profiles)+'\n');
}
void bake();
