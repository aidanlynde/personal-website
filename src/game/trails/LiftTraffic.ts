import * as THREE from 'three';
import { stationYaw } from '../stations';
import { Path } from '../../journey/osm';
import { carGeometry, carKind, HANG, type CarKind } from '../avatar/gear';
import { figureMaterial } from '../avatar/figure';
import { palette, setPalette } from '../avatar/inks';
import type { Lift, Season, Vec3 } from '../types';

type Loop = { lift: Lift; path: Path; count: number; dir: number; bounds: THREE.Box3 };

// One batch per vehicle shape, shared with the ridden version. Keep both
// strands of a loop attached to their own cable, even on diagonal spans.
export class LiftTraffic {
  readonly group = new THREE.Group();
  private batches = new Map<CarKind, { mesh: THREE.InstancedMesh; loops: Loop[] }>();
  private material: THREE.ShaderMaterial;
  private matrix = new THREE.Matrix4();

  constructor(sun: THREE.Vector3, lifts: Lift[], cable: (points: Vec3[]) => void) {
    const pal = palette();
    setPalette(pal, true);
    this.material = figureMaterial(sun, pal);
    const routes = new Map<CarKind, Loop[]>();
    for (const lift of lifts) {
      const kind = carKind(lift.type);
      if (!lift.seasons.length || lift.tunnel || lift.line.length < 2 || lift.osmType === 'magic_carpet' || lift.type === 'funicular') continue;
      const pts = lift.line, a = pts[0], b = pts[pts.length-1];
      const yaw = Math.atan2(b[0]-a[0], a[2]-b[2]);
      const loops = routes.get(kind) ?? [];
      routes.set(kind, loops);
      for (const dir of kind === 'train' ? [1] : [1,-1]) {
        const offset = dir === 1 ? 0 : kind === 'cablecar' ? 7 : 4;
        const line: Vec3[] = pts.map(([x,y,z]) => [x + Math.cos(yaw)*offset, y + (kind === 'tbar' ? 5 : 0), z + Math.sin(yaw)*offset]);
        if (offset) cable(line);
        const path = new Path(line);
        if (path.length < 1) continue;
        const count = kind === 'cablecar' || kind === 'train' ? 1 : Math.ceil(path.length / (kind === 'gondola' ? 90 : 60));
        const bounds = new THREE.Box3().setFromPoints(line.map(p => new THREE.Vector3(...p)));
        loops.push({ lift, path, count, dir, bounds });
      }
    }
    for (const [kind, loops] of routes) {
      const mesh = new THREE.InstancedMesh(carGeometry(kind,HANG[kind]), this.material, loops.reduce((n,l) => n+l.count+1,0));
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.count = 0;
      mesh.frustumCulled = false;
      this.batches.set(kind, { mesh, loops });
      this.group.add(mesh);
    }
  }

  update(time: number, season: Season, x: number, z: number, riding: boolean) {
    for (const [kind, { mesh, loops }] of this.batches) {
      mesh.count = 0;
      const range = kind === 'cablecar' || kind === 'train' ? 1500 : 850;
      for (const { lift, path, count, dir, bounds: {min,max} } of loops) {
        if (!lift.seasons.includes(season) || x < min.x-range || x > max.x+range || z < min.z-range || z > max.z+range) continue;
        const L = path.length;
        // Keep a vehicle waiting before F and after the skier clears the
        // platform. The animated car owns the bay while its rider is near.
        const end = dir === 1 ? 'bottom' : 'top';
        const [dx,dy,dz] = lift[end].pos;
        const distance = (dx-x)**2 + (dz-z)**2;
        if (distance < range*range && !(riding && distance < 34*34)) {
          this.matrix.makeRotationY(-stationYaw(lift,end));
          this.matrix.setPosition(dx,dy+(kind === 'chair' ? .65 : .22),dz);
          mesh.setMatrixAt(mesh.count++,this.matrix);
        }
        const t = time / (lift.seconds || L/5);
        const shuttle = kind === 'cablecar' || kind === 'train';
        const phase = shuttle ? .5-.5*Math.cos(Math.PI*t) : t%1;
        for (let i=0; i<count; i++) {
          const s = (shuttle ? phase : (phase + i/count)%1) * L;
          const d = dir === 1 ? s : L-s;
          if (d < 12 || L-d < 12) continue;
          const [px,py,pz] = path.at(d);
          const r2 = (px-x)**2 + (pz-z)**2;
          if (r2 > range*range || (riding && r2 < 16*16)) continue;
          const a = path.at(d-2), b = path.at(d+2);
          this.matrix.makeRotationY(-Math.atan2(dir*(b[0]-a[0]),dir*(a[2]-b[2])));
          this.matrix.setPosition(px,py-HANG[kind],pz);
          mesh.setMatrixAt(mesh.count++, this.matrix);
        }
      }
      if (mesh.count) mesh.instanceMatrix.needsUpdate = true;
    }
  }

  dispose() {
    for (const {mesh} of this.batches.values()) { mesh.dispose(); mesh.geometry.dispose(); }
    this.material.dispose();
  }
}
