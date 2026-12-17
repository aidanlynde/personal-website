// Builds the scene from the baked assets and renders one frame: reflection -> scene (plates) -> print.
import * as THREE from 'three';
import type { Assets, TileData, TileName, Vec3 } from './data';
import { JourneyCamera, V } from './camera';
import { Terrain, sm } from './terrain';
import { INKS, VARIANTS, type VariantKey } from './palette';
import * as S from './shaders';
import { hutBuildings, rerouteThroughTown, townBuildings, type Building } from './town';
import { Life, type Places } from './life';
import { applyOsmTrail, buildingGeometry, footMaterial, lineGeometry, lineMaterial, Movers, Path, poi, type OsmBuilding } from './osm';
import { CHAPTERS } from './chapters';
import { MARKS } from './progress';

export type Tier = 'high' | 'low';

const MESH_RES: Record<Tier, Record<TileName, number>> = {
  high: { near: 384, horn: 640, far: 600, outer: 320 },
  low: { near: 256, horn: 384, far: 420, outer: 220 },
};

function dataTexture(bm: ImageBitmap) {
  const t = new THREE.Texture(bm as unknown as HTMLImageElement);
  t.flipY = false;
  t.colorSpace = THREE.NoColorSpace;
  t.minFilter = THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.needsUpdate = true;
  return t;
}

// ink colours are used as-is (sRGB); THREE.Color would convert hex to linear light and darken every ink
const ink = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return new THREE.Vector3(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};

const rectOf = (r: { minX: number; maxX: number; minZ: number; maxZ: number }) =>
  new THREE.Vector4(r.minX, r.minZ, r.maxX - r.minX, r.maxZ - r.minZ);

const mat = (vertexShader: string, fragmentShader: string, uniforms: Record<string, THREE.IUniform>, extra: Partial<THREE.ShaderMaterialParameters> = {}) =>
  new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader, fragmentShader, uniforms, ...extra });

// Unit shapes for the village, flat-shaded. Walls: a box standing on y = 0. Roof: a prism with its ridge along z,
// apex at y = 1. Spire: a four-sided pyramid.
function unitShapes() {
  const flat = (g: THREE.BufferGeometry) => { const n = g.index ? g.toNonIndexed() : g; n.computeVertexNormals(); return n; };
  const fit = (g: THREE.BufferGeometry) => {
    g.computeBoundingBox();
    const b = g.boundingBox!;
    g.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2);
    g.scale(1 / (b.max.x - b.min.x), 1 / (b.max.y - b.min.y), 1 / (b.max.z - b.min.z));
    return g;
  };
  const walls = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const prism = new THREE.CylinderGeometry(1, 1, 1, 3, 1);
  prism.rotateX(Math.PI / 2); prism.rotateZ(Math.PI);
  const roof = flat(fit(prism));
  const cone = new THREE.ConeGeometry(1, 1, 4, 1);
  cone.rotateY(Math.PI / 4);
  const spire = flat(fit(cone));
  return { walls, roof, spire };
}

export class World {
  scene = new THREE.Scene();
  printScene = new THREE.Scene();
  cam = new THREE.PerspectiveCamera();
  reflCam = new THREE.PerspectiveCamera();
  ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  terrain: Terrain;
  jc: JourneyCamera;
  variant: VariantKey = 'A';
  progress = 0;
  private rt: THREE.WebGLRenderTarget | null = null;
  private reflRt: THREE.WebGLRenderTarget | null = null;
  private terrainMats: THREE.ShaderMaterial[] = [];
  private clipMats: THREE.ShaderMaterial[] = [];
  private skyMat: THREE.ShaderMaterial;
  private waterMat: THREE.ShaderMaterial;
  private printMat: THREE.ShaderMaterial;
  private clouds: { mesh: THREE.Mesh; base: Vec3; v: number; w: number; h: number }[] = [];
  private figure: THREE.Mesh;
  private figureFeet: Vec3;
  private disposables: { dispose(): void }[] = [];
  private water: THREE.Mesh;
  private sun: THREE.Vector3;
  private tileMeshes: Partial<Record<TileName, THREE.Mesh>> = {};
  /** 0 summer .. 1 winter (eased by the stage) */
  winter = 0;
  /** 0 while travelling .. 1 when the camera has settled; drives the breathing sway */
  idle = 0;
  /** small look-around offsets (radians), added to the journey camera */
  /** 0..1: the image softens behind a card being read */
  blur = 0;
  lookYaw = 0;
  lookPitch = 0;
  life: Life;
  private winterMats: THREE.ShaderMaterial[] = [];
  private shapes = unitShapes();
  /** print-run intro: how far each plate (light, mid, shade, key) has printed, 0..1 */
  plates = new THREE.Vector4(1, 1, 1, 1);

  constructor(private assets: Assets, private tier: Tier, private reduceMotion: boolean) {
    const { route } = assets;
    this.terrain = new Terrain({ near: assets.near.tile, far: assets.far.tile });
    this.sun = new THREE.Vector3(...route.sunDir).normalize();
    const sun = this.sun;
    const nearMask = this.addTile('near', assets.near);
    this.addTile('far', assets.far);

    // sky: drawn first, behind everything
    this.skyMat = mat(S.SKY_VERT, S.SKY_FRAG, { uInvProj: { value: new THREE.Matrix4() }, uCamWorld: { value: new THREE.Matrix4() } },
      { depthTest: false, depthWrite: false });
    const quad = new THREE.PlaneGeometry(2, 2);
    const sky = new THREE.Mesh(quad, this.skyMat);
    sky.frustumCulled = false; sky.renderOrder = -10;
    this.scene.add(sky);

    // the lake: a flat plane at the lake level, clipped by the baked lake mask
    const nr = route.tiles.near;
    const wg = new THREE.PlaneGeometry(nr.maxX - nr.minX, nr.maxZ - nr.minZ);
    wg.rotateX(-Math.PI / 2); wg.translate((nr.minX + nr.maxX) / 2, 0, (nr.minZ + nr.maxZ) / 2);
    this.waterMat = mat(S.WATER_VERT, S.WATER_FRAG, {
      uMask: { value: nearMask }, uRect: { value: rectOf(nr) }, uRefl: { value: null },
      uReflVP: { value: new THREE.Matrix4() }, uSun: { value: sun }, uTime: { value: 0 }, uWinter: { value: 0 },
    });
    this.winterMats.push(this.waterMat);
    this.water = new THREE.Mesh(wg, this.waterMat);
    this.water.frustumCulled = false; this.water.renderOrder = 3;
    this.scene.add(this.water);

    // the trail goes through Zermatt (rerouted at runtime; see town.ts) before the camera reads it
    // with OpenStreetMap data the walk follows the real paths (osm.ts); otherwise the prototype trail is rerouted
    const osm = assets.osm;
    if (osm) applyOsmTrail(route, osm);
    rerouteThroughTown(route, this.terrain);
    this.jc = new JourneyCamera(route, this.terrain, reduceMotion);
    if (osm && Math.abs(this.jc.LEN - MARKS.end) > 30) console.warn(`journey: trail is ${this.jc.LEN.toFixed(0)} m, MARKS.end ${MARKS.end}`);
    if (osm) {
      const ch = poi(osm, 'church', /Mauritius/);
      if (ch) this.jc.church = [ch.x, this.terrain.groundAt(ch.x, ch.z) + 10, ch.z];
    }

    // clouds: the photo's own cloud silhouettes, placed along the photo rays (prototype), plus a lower deck
    // around the ridge so the climb passes above cloud
    const sprite = new THREE.PlaneGeometry(2, 2);
    this.disposables.push(quad, wg, sprite);
    const { TX, TY, C0, F0, ROLL } = this.jc;
    let r0 = V.norm(V.cross(F0, [0, 1, 0])), u0 = V.cross(r0, F0);
    { const c = Math.cos(ROLL), s = Math.sin(ROLL), r2 = V.add(V.mul(r0, c), V.mul(u0, s)); u0 = V.add(V.mul(r0, -s), V.mul(u0, c)); r0 = r2; }
    const toWorld = (d: Vec3): Vec3 => V.add(V.add(V.mul(r0, d[0]), V.mul(u0, d[1])), V.mul(F0, -d[2]));
    const cloudTex = assets.clouds.map((bm) => { const t = dataTexture(bm); this.disposables.push(t); return t; });
    const areas = route.clouds.map((c) => (c.u1 - c.u0) * (c.v1 - c.v0));
    const order = [...areas.keys()].sort((a, b) => areas[a] - areas[b]);
    const addCloud = (tex: THREE.Texture, base: Vec3, w: number, h: number, v: number) => {
      const m = mat(S.SPRITE_VERT, S.CLOUD_FRAG, {
        uTex: { value: tex }, uCtr: { value: new THREE.Vector3() }, uSize: { value: new THREE.Vector2(w, h) },
        uRight: { value: new THREE.Vector3() }, uUp: { value: new THREE.Vector3() }, uClip: { value: 0 },
      });
      const mesh = new THREE.Mesh(sprite, m);
      mesh.frustumCulled = false; mesh.renderOrder = 6;
      this.scene.add(mesh); this.clipMats.push(m); this.disposables.push(m);
      this.clouds.push({ mesh, base, v, w, h });
    };
    route.clouds.forEach((c, i) => {
      const rank = route.clouds.length > 1 ? order.indexOf(i) / (route.clouds.length - 1) : 0.5, Dd = 5000 + 4000 * rank;
      const uc = (c.u0 + c.u1) / 2, vc = (c.v0 + c.v1) / 2;
      const dc = V.norm([(uc - 0.5) * 2 * TX, (0.5 - vc) * 2 * TY, -1]), Dz = Dd * -dc[2];
      const ctr = V.add(C0, V.mul(toWorld(dc), Dd));
      const w = (c.u1 - c.u0) * 2 * TX * Dz, h = (c.v1 - c.v0) * 2 * TY * Dz;
      addCloud(cloudTex[i], V.sub(ctr, V.mul(u0, h / 2)), w, h, 2 + (i % 3));
    });
    if (!new URLSearchParams(location.search).has('nolowclouds')) {
      const big = order.slice(-4);
      const sBase = this.jc.stopF[2] * this.jc.LEN, sRidge = this.jc.stopF[3] * this.jc.LEN;
      [[0.2, 1, 520], [0.55, -1, 700], [0.85, 1, 900], [1.15, -1, 620]].forEach(([f, side, off], k) => {
        const s = sBase + (sRidge - sBase) * f;
        const p = this.jc.trailAt(s), q = this.jc.trailAt(s + 40);
        const t = V.norm([q[0] - p[0], 0, q[2] - p[2]]), L: Vec3 = [-t[2] * side, 0, t[0] * side];
        const base = V.add(p, V.mul(L, off));
        base[1] = 3420 + 90 * k - route.lakeAbs;
        const ci = big[k % big.length], a = route.clouds[ci];
        const w = 420 + 120 * k, h = w * ((a.v1 - a.v0) / (a.u1 - a.u0)) * (TY / TX) * 0.75;
        addCloud(cloudTex[ci], base, w, h, 1.5);
      });
    }

    // the figure on the shore
    const figTex = dataTexture(assets.figure);
    const AP = route.trail.aidan;
    const AH = 1.75, AW = (AH * route.figureSize[0]) / route.figureSize[1];
    this.figureFeet = [AP[0], this.terrain.groundAt(AP[0], AP[2]) - 0.06, AP[2]];
    const fm = mat(S.SPRITE_VERT, S.FIGURE_FRAG, {
      uTex: { value: figTex }, uCtr: { value: new THREE.Vector3(...this.figureFeet) }, uSize: { value: new THREE.Vector2(AW, AH) },
      uRight: { value: new THREE.Vector3() }, uUp: { value: new THREE.Vector3(0, 1, 0) }, uClip: { value: 0 },
    });
    this.figure = new THREE.Mesh(sprite, fm);
    this.figure.frustumCulled = false; this.figure.renderOrder = 5;
    this.scene.add(this.figure);
    this.disposables.push(figTex, fm);

    // trees: instanced ink triangles where the orthophoto shows forest
    if (route.trees.length) {
      const cone = new THREE.ConeGeometry(0.22, 1, 7, 1); cone.translate(0, 0.5, 0);
      const tm = mat(S.TREE_VERT, S.TREE_FRAG, { uSun: { value: sun }, uClip: { value: 0 }, uWinter: { value: 0 } });
      this.winterMats.push(tm);
      const inst = new THREE.InstancedMesh(cone, tm, route.trees.length);
      const o = new THREE.Object3D();
      route.trees.forEach(([x, , z, h], i) => {
        o.position.set(x, this.terrain.groundAt(x, z) - 1.5, z); o.scale.set(h, h, h); o.rotation.y = i * 2.39; o.updateMatrix();
        inst.setMatrixAt(i, o.matrix);
      });
      inst.frustumCulled = false; inst.renderOrder = 4;
      this.scene.add(inst); this.clipMats.push(tm); this.disposables.push(cone, tm);
    }

    // the village, then the seasonal life (skiers, gliders, snowfall)
    if (osm) {
      // real footprints; those up on the peak's tile wait for its exact ground (stage 2)
      const hr = route.tiles.horn;
      const inHorn = (b: OsmBuilding) => b.p[0][0] > hr.minX + 40 && b.p[0][0] < hr.maxX - 40 && b.p[0][1] > hr.minZ + 40 && b.p[0][1] < hr.maxZ - 40;
      this.addFootprints(osm.buildings.filter((b) => !inHorn(b)));
      this.pendingFoot = osm.buildings.filter(inHorn);
      const lm = lineMaterial(S);
      const lines = new THREE.LineSegments(lineGeometry(osm, this.terrain, route.trail.points), lm);
      lines.frustumCulled = false; lines.renderOrder = 7;
      this.scene.add(lines);
      this.clipMats.push(lm); this.winterMats.push(lm); this.disposables.push(lines.geometry, lm);
      this.movers = new Movers(osm, this.terrain, S);
      this.scene.add(this.movers.points);
      this.clipMats.push(this.movers.mat); this.disposables.push(this.movers);
    } else this.addBuildings(townBuildings(route, this.terrain, tier));
    {
      // where the camera is while each card is up on the way down to Zermatt and up toward the hut
      const holds = CHAPTERS.filter((c) => c.card && c.at > 200 && c.at < this.jc.LEN - 3000).map((c) => c.at + c.walk * 0.5);
      const views = holds.map((sh) => { const c = this.jc.at(this.jc.pAt(sh), 0, 1.6); return { pos: c.pos, dir: c.dir }; });
      let places: Places | undefined;
      if (osm) {
        const jc = this.jc, lp = (k: string, re: RegExp) => { const q = poi(osm, k, re); return q ? [q.x, q.y, q.z] as Vec3 : undefined; };
        places = {
          trail: new Path(route.trail.points), town: [jc.sTown0, jc.sTown1], schwarzsee: MARKS.schwarzsee,
          hut: jc.stopF[2] * jc.LEN, summit: jc.LEN, heliport: lp('heliport', /Air Zermatt/), helipad: lp('helipad', /Hörnli/),
        };
        // the winter runs: skiers come down toward Zermatt from Sunnegga and down the Furi runs too
        for (const sv of [MARKS.town0 - 1500, MARKS.town1 + 900, MARKS.furi + 300, MARKS.schwarzsee - 600]) {
          const c = jc.at(jc.pAt(sv), 0, 1.6); views.push({ pos: c.pos, dir: c.dir });
        }
      }
      this.life = new Life(this.scene, route, this.terrain, tier, views, places);
    }
    this.clipMats.push(...this.life.clipMats);
    this.disposables.push(this.life, this.shapes.walls, this.shapes.roof, this.shapes.spire);

    // print pass
    this.printMat = mat(S.PRINT_VERT, S.PRINT_FRAG, {
      tPlates: { value: null }, tGeo: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uTime: { value: 0 },
      uDrift: { value: 1 }, uPx: { value: 1 }, uTwoInk: { value: 0 }, uPlates: { value: this.plates },
      uPaper: { value: ink(INKS.paper) }, uInkY: { value: ink(INKS.light) },
      uInkO: { value: ink(INKS.mid) }, uInkB: { value: ink(INKS.blue) }, uInkK: { value: ink(INKS.black) },
      uBlur: { value: 0 },
      uReg: { value: [new THREE.Vector2(0.9, -0.4), new THREE.Vector2(-0.7, 0.6), new THREE.Vector2(0.35, 0.55), new THREE.Vector2(0, 0)] },
    }, { depthTest: false, depthWrite: false });
    const pq = new THREE.Mesh(quad, this.printMat);
    pq.frustumCulled = false;
    this.printScene.add(pq);
    this.disposables.push(this.printMat);
  }

  private pendingFoot: OsmBuilding[] = [];
  private smoothDir: Vec3 | null = null;
  private lastTime = -1;
  private movers: Movers | null = null;

  /** Buildings from their real outlines (osm.ts), as one mesh. */
  private addFootprints(bs: OsmBuilding[]) {
    if (!bs.length) return;
    const g = buildingGeometry(bs, this.terrain);
    const m = footMaterial(S, this.sun);
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false; mesh.renderOrder = 4;
    this.scene.add(mesh);
    this.clipMats.push(m); this.winterMats.push(m); this.disposables.push(g, m);
  }

  /** Walls, roofs and (for towers) spires for a set of buildings, as three instanced meshes. */
  private addBuildings(bs: Building[]) {
    if (!bs.length) return;
    const parts: { geo: THREE.BufferGeometry; roof: number; items: { m: THREE.Matrix4; size: [number, number, number]; kind: number }[] }[] = [
      { geo: this.shapes.walls, roof: 0, items: [] }, { geo: this.shapes.roof, roof: 1, items: [] }, { geo: this.shapes.spire, roof: 2, items: [] },
    ];
    const o = new THREE.Object3D();
    const put = (i: number, b: Building, y: number, size: [number, number, number]) => {
      o.position.set(b.x, y, b.z); o.rotation.set(0, b.rot, 0); o.scale.set(...size); o.updateMatrix();
      parts[i].items.push({ m: o.matrix.clone(), size, kind: b.kind });
    };
    for (const b of bs) {
      // sunk 4 m so none float where the coarse mesh dips below the data
      put(0, b, b.y - 4, [b.w, b.h + 4, b.d]);
      if (b.kind === 2) put(2, b, b.y + b.h, [b.w * 1.05, b.roof, b.d * 1.05]);
      else put(1, b, b.y + b.h - 0.4, [b.w * 1.16, b.roof, b.d * 1.1]);   // eaves past the walls
    }
    for (const part of parts) {
      if (!part.items.length) continue;
      const g = part.geo.clone();
      const n = part.items.length;
      const size = new Float32Array(n * 3), kind = new Float32Array(n);
      part.items.forEach((it, i) => { size.set(it.size, i * 3); kind[i] = it.kind; });
      g.setAttribute('aSize', new THREE.InstancedBufferAttribute(size, 3));
      g.setAttribute('aKind', new THREE.InstancedBufferAttribute(kind, 1));
      const m = mat(S.BUILDING_VERT, S.BUILDING_FRAG, { uSun: { value: this.sun }, uClip: { value: 0 }, uRoof: { value: part.roof }, uWinter: { value: 0 } });
      const inst = new THREE.InstancedMesh(g, m, n);
      part.items.forEach((it, i) => inst.setMatrixAt(i, it.m));
      inst.frustumCulled = false; inst.renderOrder = 4;
      this.scene.add(inst);
      this.clipMats.push(m); this.winterMats.push(m); this.disposables.push(g, m);
    }
  }

  /** Builds (or rebuilds) one terrain tile's mesh; returns its mask texture. */
  private addTile(n: TileName, data: TileData, maskTex?: THREE.Texture) {
    const kind = { near: 0, horn: 1, far: 2, outer: 3 }[n];
    const info = this.assets.route.tiles[n], r = MESH_RES[this.tier][n];
    const nz = Math.max(2, Math.round(r * Math.min(1, (info.maxZ - info.minZ) / (info.maxX - info.minX))));
    const nx = Math.max(2, Math.round((nz * (info.maxX - info.minX)) / (info.maxZ - info.minZ)));
    const g = this.terrain.geometry(n, nx, nz);
    const old = this.tileMeshes[n];
    if (old) { old.geometry.dispose(); old.geometry = g; this.disposables.push(g); return maskTex!; }
    const tex = maskTex ?? dataTexture(data.mask);
    const m = mat(S.TERRAIN_VERT, S.TERRAIN_FRAG, {
      uMask: { value: tex }, uRect: { value: rectOf(info) }, uSun: { value: this.sun },
      uLakeAbs: { value: this.assets.route.lakeAbs }, uContour: { value: 0.15 }, uClip: { value: 0 },
      uMaskKind: { value: kind }, uHatch: { value: 1 }, uSnowLine: { value: 3050 }, uLinePx: { value: 1 }, uWinter: { value: 0 },
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    mesh.renderOrder = kind;
    this.scene.add(mesh);
    this.tileMeshes[n] = mesh;
    this.terrainMats.push(m); this.clipMats.push(m);
    this.disposables.push(g, m, tex);
    return tex;
  }

  /** Stage 2, once it has streamed in: the peak at full resolution (the far tile is rebuilt to sit under it)
   *  and the coarse outer ring out to the horizon. */
  addStage2(horn: TileData, outer: TileData | null) {
    if (this.terrain.tiles.horn) return;
    this.terrain.tiles.horn = horn.tile;
    this.addTile('horn', horn);
    const farMat = this.tileMeshes.far!.material as THREE.ShaderMaterial;
    this.addTile('far', this.assets.far, farMat.uniforms.uMask.value);
    if (outer) {
      this.terrain.tiles.outer = outer.tile;
      this.addTile('outer', outer);
    }
    // the hut, now that the ground under it is exact; the camera frames its establishing shot on it
    const osm = this.assets.osm, hp = osm && poi(osm, 'hut', /Hörnli/);
    if (osm && hp) {
      this.addFootprints(this.pendingFoot);
      this.pendingFoot = [];
      this.jc.hut = [hp.x, this.terrain.groundAt(hp.x, hp.z) + 6, hp.z];
    } else {
      const hut = hutBuildings(this.assets.route, this.terrain);
      this.addBuildings(hut);
      this.jc.hut = [hut[0].x, hut[0].y + 6, hut[0].z];
    }
  }

  private targets(w: number, h: number) {
    if (this.rt && this.rt.width === w && this.rt.height === h) return;
    this.rt?.dispose(); this.reflRt?.dispose();
    const opts = { count: 2, type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true };
    this.rt = new THREE.WebGLRenderTarget(w, h, opts);
    this.rt.textures[1].minFilter = this.rt.textures[1].magFilter = THREE.NearestFilter;
    this.reflRt = new THREE.WebGLRenderTarget(Math.max(2, w >> 1), Math.max(2, h >> 1), opts);
  }

  private setCamera(c: THREE.PerspectiveCamera, pos: Vec3, dir: Vec3, up: Vec3, f: { l: number; r: number; b: number; t: number; near: number; far: number }) {
    c.position.set(...pos);
    c.up.set(...up);
    c.lookAt(pos[0] + dir[0], pos[1] + dir[1], pos[2] + dir[2]);
    c.updateMatrixWorld(true);
    c.near = f.near; c.far = f.far;
    c.projectionMatrix.makePerspective(f.l, f.r, f.t, f.b, f.near, f.far);
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
  }

  render(gl: THREE.WebGLRenderer, w: number, h: number, dpr: number, time: number) {
    this.targets(w, h);
    const v = VARIANTS[this.variant];
    const st = this.jc.at(this.progress, time, w / h);
    // the head turns like a walker's, not a gimbal's: the heading eases after the path's corners (~0.4 s), so a
    // sharp bend in the real footpath never whips the view. Big jumps (a cut, a pinned test view) snap.
    {
      const dt = this.lastTime < 0 ? 1 : Math.min(0.1, Math.max(0, time - this.lastTime));
      this.lastTime = time;
      const sd = this.smoothDir, d = st.dir;
      const cos = sd ? sd[0] * d[0] + sd[1] * d[1] + sd[2] * d[2] : -1;
      if (!sd || cos < 0.5 || dt <= 0 || st.s < 60 || this.reduceMotion) this.smoothDir = [...d] as Vec3;
      else {
        const k = 1 - Math.exp(-dt / 0.4);
        const f = V.norm([sd[0] + (d[0] - sd[0]) * k, sd[1] + (d[1] - sd[1]) * k, sd[2] + (d[2] - sd[2]) * k]);
        this.smoothDir = f;
        const r = V.norm(V.cross(f, [0, 1, 0]));
        st.dir = f; st.right = r; st.up = V.cross(r, f);
      }
    }
    // look-around on top of the journey camera: turn about the vertical (positive yaw looks right), then tilt
    // about the turned camera's own right axis; the whole basis turns, so any roll is kept
    if (this.lookYaw || this.lookPitch) {
      const rot = (v: Vec3, a: Vec3, ang: number): Vec3 => {
        const c = Math.cos(ang), s = Math.sin(ang), d = a[0] * v[0] + a[1] * v[1] + a[2] * v[2];
        const x: Vec3 = [a[1] * v[2] - a[2] * v[1], a[2] * v[0] - a[0] * v[2], a[0] * v[1] - a[1] * v[0]];
        return [v[0] * c + x[0] * s + a[0] * d * (1 - c), v[1] * c + x[1] * s + a[1] * d * (1 - c), v[2] * c + x[2] * s + a[2] * d * (1 - c)];
      };
      const Y: Vec3 = [0, 1, 0];
      const r = rot(st.right, Y, -this.lookYaw);
      let f = rot(st.dir, Y, -this.lookYaw), u = rot(st.up, Y, -this.lookYaw);
      // keep the tilt short of straight up or down
      const el = Math.asin(Math.max(-1, Math.min(1, f[1])));
      const pitch = Math.max(-1.1 - el, Math.min(1.1 - el, this.lookPitch));
      f = rot(f, r, pitch); u = rot(u, r, pitch);
      st.dir = V.norm(f); st.right = V.norm(r); st.up = V.norm(u);
    }
    // seasons: snow comes down the mountain to the valley floor
    const wn = this.winter, wOn = wn > 0.5 ? 1 : 0;
    for (const m of this.terrainMats) { m.uniforms.uSnowLine.value = 3050 - 1700 * wn; m.uniforms.uWinter.value = wOn; }
    for (const m of this.winterMats) m.uniforms.uWinter.value = wOn;
    this.life.update(time, wn, dpr, st.right, st.up);
    this.movers?.update(time, dpr, (h * st.frustum.near) / (st.frustum.t - st.frustum.b));
    // contours come forward on the ridge (and everywhere in variant C)
    const ridge = sm(0.6, 0.75, this.progress) * (1 - 0.6 * sm(0.8, 1.0, this.progress));
    const contour = Math.max(v.contour, 0.12 + 0.75 * ridge);
    for (const m of this.terrainMats) {
      m.uniforms.uContour.value = contour; m.uniforms.uHatch.value = v.hatch; m.uniforms.uLinePx.value = dpr;
    }
    this.printMat.uniforms.uTwoInk.value = v.twoInk ? 1 : 0;

    this.setCamera(this.cam, st.pos, st.dir, st.up, st.frustum);

    // billboards face the camera
    const right = new THREE.Vector3(...st.right), up = new THREE.Vector3(...st.up);
    for (const c of this.clouds) {
      const m = c.mesh.material as THREE.ShaderMaterial;
      m.uniforms.uCtr.value.set(c.base[0] + c.v * time, c.base[1], c.base[2] - c.v * 0.3 * time);
      m.uniforms.uRight.value.copy(right); m.uniforms.uUp.value.copy(up);
    }
    const fm = this.figure.material as THREE.ShaderMaterial;
    fm.uniforms.uRight.value.set(st.right[0], 0, st.right[2]).normalize();
    this.figure.visible = V.len(V.sub(st.pos, this.figureFeet)) < 600;

    // 1. reflection (mirror about the lake surface), only while the lake is in view
    const lakeOn = st.pos[1] < 400 && st.s < 2500 && wOn === 0;
    this.water.visible = lakeOn;
    if (lakeOn && this.reflRt) {
      const mp: Vec3 = [st.pos[0], -st.pos[1], st.pos[2]], md: Vec3 = [st.dir[0], -st.dir[1], st.dir[2]], mu: Vec3 = [st.up[0], -st.up[1], st.up[2]];
      this.setCamera(this.reflCam, mp, md, mu, { ...st.frustum, near: Math.max(st.frustum.near, 1) });
      for (const m of this.clipMats) m.uniforms.uClip.value = 1;
      this.updateSky(this.reflCam);
      this.figure.visible = false; this.water.visible = false;
      gl.setRenderTarget(this.reflRt); gl.clear(); gl.render(this.scene, this.reflCam);
      for (const m of this.clipMats) m.uniforms.uClip.value = 0;
      this.water.visible = true; this.figure.visible = V.len(V.sub(st.pos, this.figureFeet)) < 600;
      this.waterMat.uniforms.uRefl.value = this.reflRt.textures[0];
      this.waterMat.uniforms.uReflVP.value.multiplyMatrices(this.reflCam.projectionMatrix, this.reflCam.matrixWorldInverse);
    }
    this.waterMat.uniforms.uTime.value = time;

    // 2. scene into the plates
    this.updateSky(this.cam);
    gl.setRenderTarget(this.rt); gl.clear(); gl.render(this.scene, this.cam);

    // 3. print
    const pm = this.printMat.uniforms;
    pm.tPlates.value = this.rt!.textures[0]; pm.tGeo.value = this.rt!.textures[1];
    pm.uRes.value.set(w, h); pm.uTime.value = time; pm.uPx.value = dpr;
    pm.uDrift.value = this.reduceMotion ? 0 : 1 + 0.35 * Math.sin(time * 0.21);
    pm.uBlur.value = this.blur * 5;
    gl.setRenderTarget(null); gl.render(this.printScene, this.ortho);
    // 4. snowfall, straight onto the print
    if (wn > 0.01) {
      const ac = gl.autoClear;
      gl.autoClear = false;
      gl.render(this.life.snowScene, this.cam);
      gl.autoClear = ac;
    }
    return st;
  }

  private updateSky(c: THREE.PerspectiveCamera) {
    this.skyMat.uniforms.uInvProj.value.copy(c.projectionMatrixInverse);
    this.skyMat.uniforms.uCamWorld.value.copy(c.matrixWorld);
  }

  dispose() {
    this.rt?.dispose(); this.reflRt?.dispose();
    for (const d of this.disposables) d.dispose();
  }
}
