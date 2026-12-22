// The print. Each frame: the sky and the scene into the plates (ink coverage, geometry, the spot stone), then the
// print pass lays the inks onto paper with grain, misregistration and ink outlines, then snowfall on top.
import * as THREE from 'three';
import type { Course } from '../course';
import type { Vec3 } from '../math';
import type { Pose } from '../sim/run';
import { Bunny, Tracks } from './bunny';
import { INKS } from './palette';
import { buildScene, type Props } from './scene';
import { PRINT_FRAG, PRINT_VERT, SKY_FRAG, SKY_VERT, SNOW_FRAG, SNOW_VERT } from './shaders';

// ink colours are used as-is (sRGB), as on the site: THREE.Color would convert hex to linear light and darken every ink
const inkV = (hex: string) => { const n = parseInt(hex.slice(1), 16); return new THREE.Vector3(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); };

export type View = { pos: Vec3; look: Vec3; fov: number };
export type RunState = { carrotTaken: boolean[]; ringTaken: boolean[]; gateDone: boolean[] };

export class World {
  readonly gl: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly cam = new THREE.PerspectiveCamera(60, 1, 0.2, 30000);
  readonly bunny: Bunny;
  readonly tracks = new Tracks();
  private props: Props;
  private rt: THREE.WebGLRenderTarget | null = null;
  private printScene = new THREE.Scene();
  private snowScene = new THREE.Scene();
  private ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private printMat: THREE.ShaderMaterial;
  private skyMat: THREE.ShaderMaterial;
  private snowMat: THREE.ShaderMaterial;
  private plates = new THREE.Vector4(0, 0, 0, 0);
  private intro = 0;
  readonly sun: THREE.Vector3;
  dpr = 1;
  reduceMotion = false;

  constructor(canvas: HTMLCanvasElement, readonly course: Course) {
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false });
    this.gl.autoClear = true;
    this.gl.setClearColor(0x000000, 0);
    this.sun = new THREE.Vector3(...course.sun).normalize();
    const quad = new THREE.BufferGeometry();
    quad.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));

    // sky first, behind everything
    this.skyMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, depthWrite: false, depthTest: false,
      uniforms: { uInvProj: { value: new THREE.Matrix4() }, uCamWorld: { value: new THREE.Matrix4() }, uGrey: { value: course.conditions.snowfall * 0.6 } },
    });
    const sky = new THREE.Mesh(quad, this.skyMat);
    sky.frustumCulled = false; sky.renderOrder = -10;
    this.scene.add(sky);

    this.props = buildScene(course, this.sun);
    this.scene.add(this.props.group);
    this.bunny = new Bunny(this.sun, (x, z) => course.groundAt(x, z));
    this.scene.add(this.bunny.object, this.tracks.lines.mesh);

    this.printMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: PRINT_VERT, fragmentShader: PRINT_FRAG, depthTest: false, depthWrite: false,
      uniforms: {
        tPlates: { value: null }, tGeo: { value: null }, tSpot: { value: null }, uRes: { value: new THREE.Vector2(1, 1) },
        uTime: { value: 0 }, uDrift: { value: 1 }, uPx: { value: 1 }, uPlates: { value: this.plates }, uSpotOn: { value: 0 },
        uPaper: { value: inkV(INKS.paper) }, uInkY: { value: inkV(INKS.light) }, uInkO: { value: inkV(INKS.mid) },
        uInkB: { value: inkV(INKS.blue) }, uInkK: { value: inkV(INKS.black) }, uInkS: { value: inkV(INKS.spot) }, uBlur: { value: 0 },
        uReg: { value: [new THREE.Vector2(0.9, -0.4), new THREE.Vector2(-0.7, 0.6), new THREE.Vector2(0.35, 0.55), new THREE.Vector2(0, 0), new THREE.Vector2(-0.5, -0.3)] },
      },
    });
    const pq = new THREE.Mesh(quad, this.printMat);
    pq.frustumCulled = false;
    this.printScene.add(pq);

    // snowfall: points in a box that wraps around the camera
    const n = 2500, sp = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { sp[i * 3] = i / n; sp[i * 3 + 1] = Math.random(); sp[i * 3 + 2] = Math.random(); }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    this.snowMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: SNOW_VERT, fragmentShader: SNOW_FRAG, transparent: true, depthTest: false, depthWrite: false,
      uniforms: { uTime: { value: 0 }, uPx: { value: 1 }, uAmount: { value: course.conditions.snowfall } },
    });
    const snow = new THREE.Points(sg, this.snowMat);
    snow.frustumCulled = false;
    this.snowScene.add(snow);
  }

  private targets(w: number, h: number) {
    if (this.rt && this.rt.width === w && this.rt.height === h) return;
    this.rt?.dispose();
    this.rt = new THREE.WebGLRenderTarget(w, h, { count: 3, type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true });
    this.rt.textures[1].minFilter = this.rt.textures[1].magFilter = THREE.NearestFilter;
  }

  resize(w: number, h: number, dpr: number) {
    this.dpr = dpr;
    this.gl.setPixelRatio(dpr);
    this.gl.setSize(w, h, false);
    this.cam.aspect = w / h;
  }

  /** the print-run intro: plates arrive one after another (0..1 over the whole intro) */
  setIntro(t: number) {
    this.intro = t;
    const p = (a: number) => Math.min(1, Math.max(0, (t - a) / 0.3));
    this.plates.set(p(0), p(0.15), p(0.3), p(0.45));
    this.printMat.uniforms.uSpotOn.value = p(0.6);
  }

  render(view: View, pose: Pose, state: RunState, time: number, dt: number) {
    const c = this.course;
    // props: carrots spin and bob, taken ones are gone; the next ring prints in carrot orange
    this.props.carrots.forEach((m, i) => {
      const k = c.carrots[i];
      m.visible = !state.carrotTaken[i];
      m.rotation.y = time * 2 + i;
      m.position.y = k.y + Math.sin(time * 3 + i) * 0.12;
    });
    const next = state.ringTaken.findIndex((t, i) => !t && c.rings[i].z < pose.pos[2] + 2);
    this.props.rings.forEach((r, i) => {
      const taken = state.ringTaken[i];
      r.plain.visible = !taken && i !== next;
      r.next.visible = !taken && i === next && pose.mode !== 'ski';
      if (pose.mode === 'ski' && !taken) r.plain.visible = true;
      r.next.rotation.z = time * 0.6;
    });
    this.props.gates.forEach((m, i) => { (m.material as THREE.ShaderMaterial).uniforms.uFade.value = state.gateDone[i] ? 0.35 : 1; });
    this.bunny.update(pose, dt);
    if (pose.mode === 'ski' && !pose.crash) this.tracks.push(pose.pos, pose.yaw, !pose.airborne);

    const cam = this.cam;
    cam.position.set(...view.pos);
    cam.lookAt(...view.look);
    cam.fov = view.fov;
    cam.near = 0.2; cam.far = 30000;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
    this.skyMat.uniforms.uInvProj.value.copy(cam.projectionMatrixInverse);
    this.skyMat.uniforms.uCamWorld.value.copy(cam.matrixWorld);

    const size = this.gl.getDrawingBufferSize(new THREE.Vector2());
    this.targets(size.x, size.y);
    for (const m of this.props.terrainMats) m.uniforms.uLinePx.value = this.dpr;
    const gl = this.gl;
    gl.setRenderTarget(this.rt); gl.clear(); gl.render(this.scene, cam);
    const pm = this.printMat.uniforms;
    pm.tPlates.value = this.rt!.textures[0]; pm.tGeo.value = this.rt!.textures[1]; pm.tSpot.value = this.rt!.textures[2];
    pm.uRes.value.set(size.x, size.y); pm.uTime.value = time; pm.uPx.value = this.dpr;
    pm.uDrift.value = this.reduceMotion ? 0 : 1 + 0.35 * Math.sin(time * 0.21);
    gl.setRenderTarget(null); gl.render(this.printScene, this.ortho);
    if (c.conditions.snowfall > 0.01 && this.intro >= 1) {
      this.snowMat.uniforms.uTime.value = time; this.snowMat.uniforms.uPx.value = this.dpr;
      const ac = gl.autoClear; gl.autoClear = false; gl.render(this.snowScene, cam); gl.autoClear = ac;
    }
  }

  dispose() {
    this.rt?.dispose();
    this.scene.traverse(o => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose?.();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach(x => x.dispose()); else mat?.dispose?.();
    });
    this.gl.dispose();
  }
}
