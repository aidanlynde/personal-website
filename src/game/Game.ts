// Explore mode: the loop that ties the player, the camera, the avatar, trails, checkpoints and the HUD together.
// The Stage calls update() every frame. In tour mode it returns null and the journey camera runs as before. Entering
// and leaving blend the two cameras in one continuous move (never a cut or a fade), and quick travel flies the
// camera over the map to the new place.
import type { CamState } from '../journey/camera';
import type { Assets } from '../journey/data';
import type { World } from '../journey/world';
import { Avatar } from './avatar/Avatar';
import { ChaseCamera } from './camera';
import { buildCheckpoints } from './checkpoints';
import { Input } from './input';
import { Player } from './player/Player';
import { commands, gameStore, live, mapContext } from './store';
import type { Activity, CamView, Checkpoint, Ground, Obstacles, Season, Trails, Vec3, World3 } from './types';
import { yawOf } from './types';
import { blendViews, hopLift } from './view';
import { Buildings, loadGameData, TrailIndex, TrailsLayer, WorldObstacles } from './trails'; // TRAILS
import { PlayTerrain } from './terrain/PlayTerrain'; // TERRAIN

const norm = (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export type GameFrame = { view: CamView; /** 0 = journey camera .. 1 = game camera */ k: number; lift: number };

export class Game {
  readonly player = new Player();
  readonly camera = new ChaseCamera();
  readonly input = new Input();
  readonly avatar: Avatar;
  readonly ground: Ground;
  readonly checkpoints: Checkpoint[];
  trails: Trails | null = null;
  obstacles: Obstacles | null = null;
  mode: 'tour' | 'entering' | 'explore' | 'leaving' = 'tour';
  /** 0 journey camera .. 1 game camera */
  private k = 0;
  private lift = 0;
  private hop: { from: CamView; t: number; dur: number; lift: number } | null = null;
  private last: CamView | null = null;
  private discovered = new Set<string>();
  private cardAt: string | null = null;
  /** the activity when the card opened: changing it closes the card */
  private cardAct: Activity = 'foot';
  private toastT = 0;
  /** called when the player leaves: the journey resumes at this distance along the trail (metres) */
  onLeave: ((s: number) => void) | null = null;

  constructor(private world: World, private assets: Assets) {
    const t = world.terrain;
    this.ground = {
      groundAt: (x, z) => t.groundAt(x, z),
      normalAt: (x, z) => {
        const e = 1.5;
        const gx = (t.groundAt(x + e, z) - t.groundAt(x - e, z)) / (2 * e), gz = (t.groundAt(x, z + e) - t.groundAt(x, z - e)) / (2 * e);
        return norm([-gx, 1, -gz]);
      },
    };
    this.avatar = new Avatar(world.sunDir, { ground: this.ground, winter: () => world.winter });
    world.gameLayer.add(this.avatar.object);
    this.checkpoints = buildCheckpoints(assets.osm, assets.route.summit, (x, z) => t.groundAt(x, z));
    // ---- HUD map context (HUD agent): the data the minimap and the quick-travel map draw from, published once
    mapContext.set({
      route: assets.route, osm: assets.osm, far: assets.far.tile, farMask: assets.far.mask,
      checkpoints: this.checkpoints, trails: () => this.trails,
    });
    // a new game starts in the tour, whatever an earlier one (before a hot reload) left in the HUD's store
    gameStore.set({ mode: 'tour', card: null, mapOpen: false, prompt: null, toast: null, discovered: [] });
    // ---- end HUD map context
    // the trails, lifts and obstacles (game.json, ~1 MB) load only once Explore is about to be used: never for the tour
  }

  private season(): Season { return this.world.winter > 0.5 ? 'winter' : 'summer'; }
  private w3(time: number): World3 { return { ground: this.ground, trails: this.trails, obstacles: this.obstacles, season: this.season(), time, camYaw: this.camera.yaw }; }

  /** Drop in where the journey is: on the trail under the camera, facing the way the camera looks. */
  enter(tour: CamState, time: number) {
    if (this.mode === 'explore' || this.mode === 'entering') return;
    this.trailsInit();
    const jc = this.world.jc, p = jc.trailAt(tour.s);
    const ahead = jc.trailAt(tour.s + 8);
    const d: Vec3 = [ahead[0] - p[0], 0, ahead[2] - p[2]];
    const yaw = Math.hypot(d[0], d[2]) > 0.5 ? yawOf(d) : yawOf(tour.dir);
    this.player.spawn(p, yaw, this.w3(time));
    this.camera.snap(this.player.state, this.ground);
    this.lift = hopLift(Math.hypot(tour.pos[0] - p[0], tour.pos[2] - p[2])) * 0.3;
    this.mode = 'entering';
    this.input.attach();
    this.avatar.object.visible = true;
    document.documentElement.dataset.jmode = 'explore';
    dispatchEvent(new CustomEvent('journey:mode', { detail: 'explore' }));
    gameStore.set({ mode: 'entering', card: null, mapOpen: false });
  }

  leave() {
    if (this.mode === 'tour' || this.mode === 'leaving') return;
    const s = this.nearestTrailS(this.player.state.pos);
    const tp = this.world.jc.trailAt(s), pp = this.player.state.pos;
    this.lift = hopLift(Math.hypot(tp[0] - pp[0], tp[2] - pp[2]));
    this.mode = 'leaving';
    this.input.detach();
    gameStore.set({ mode: 'leaving', card: null, mapOpen: false, prompt: null });
    this.onLeave?.(s);
  }

  /** Quick travel: put the player at a checkpoint and fly the camera there over the map. */
  travel(id: string, time: number) {
    const c = this.checkpoints.find((x) => x.id === id);
    if (!c || this.mode !== 'explore') return;
    const from = this.last;
    const sp = this.openSpawn(c.spawn.pos, c.spawn.yaw);
    this.player.spawn(sp.pos, sp.yaw, this.w3(time));
    this.camera.snap(this.player.state, this.ground);
    if (from) {
      const d = Math.hypot(from.pos[0] - c.spawn.pos[0], from.pos[2] - c.spawn.pos[2]);
      this.hop = { from, t: 0, dur: Math.min(3.2, 1.2 + d / 4000), lift: hopLift(d) };
    }
    this.cardAt = null;
    gameStore.set({ mapOpen: false, card: null });
  }

  /** A checkpoint's spawn, nudged so you never arrive inside a building or nose to a wall: out of any footprint, then
   *  the heading nearest the intended one with ~35 m of open ground ahead. */
  private openSpawn(pos: Vec3, yaw: number): { pos: Vec3; yaw: number } {
    const ob = this.obstacles;
    if (!ob) return { pos, yaw };
    const r = ob.resolve(pos[0], pos[2], 1.2);
    const x = r.x, z = r.z;
    const open = (a: number) => {
      for (let d = 3; d <= 36; d += 3) {
        const h = ob.resolve(x + Math.sin(a) * d, z - Math.cos(a) * d, 0.6);
        if (h.hit) return false;
      }
      return true;
    };
    let best = yaw;
    for (let i = 0; i <= 12; i++) {
      const a = yaw + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (Math.PI / 12);
      if (open(a)) { best = a; break; }
    }
    return { pos: [x, this.ground.groundAt(x, z), z], yaw: best };
  }

  private nearestTrailS(p: Vec3) {
    const jc = this.world.jc;
    let best = 0, bd = Infinity;
    for (let s = 0; s <= jc.LEN; s += 20) {
      const q = jc.trailAt(s), d = (q[0] - p[0]) ** 2 + (q[2] - p[2]) ** 2;
      if (d < bd) { bd = d; best = s; }
    }
    return best;
  }

  private command(time: number, tour: () => CamState) {
    for (const c of commands.drain()) {
      if (c.type === 'prefetch') this.trailsInit();
      else if (c.type === 'enter') this.enter(tour(), time);
      else if (c.type === 'leave') this.leave();
      else if (c.type === 'travel') this.travel(c.checkpoint, time);
      else if (c.type === 'activity') this.player.setActivity(c.activity as Activity, this.w3(time));
      else if (c.type === 'closeCard') gameStore.set({ card: null });
      else if (c.type === 'map') gameStore.set({ mapOpen: c.open });
    }
  }

  /** One frame. Returns the game camera and how far to blend to it, or null while the journey has the camera. */
  update(dt: number, time: number, tour: () => CamState): GameFrame | null {
    this.command(time, tour);
    this.trailsTick(dt, time); // TRAILS
    this.terrainTick(time); // TERRAIN
    if (this.mode === 'tour') return null;
    const w3 = this.w3(time);
    const ui = gameStore.get();

    if (this.mode === 'entering' || this.mode === 'explore') {
      this.input.poll();
      const inp = this.input.state;
      if (inp.back) { if (ui.mapOpen) gameStore.set({ mapOpen: false }); else if (ui.card) gameStore.set({ card: null }); else this.leave(); }
      if (inp.map) gameStore.set({ mapOpen: !ui.mapOpen });
      // the player handles interact (F), switch (Q), respawn (R) and the season changing under it
      // the map pauses the player (but not the world)
      const frozen = ui.mapOpen || !!this.hop;
      if (!frozen) this.player.update(dt, inp, w3);
    }
    const ps = this.player.state;
    this.avatar.update(ps.pose, dt, time);
    let view = this.camera.update(dt, ps, this.mode === 'leaving' ? idleInput : this.input.state, this.ground);
    if (this.hop) {
      this.hop.t += dt / this.hop.dur;
      view = blendViews(this.hop.from, view, Math.min(1, this.hop.t), this.hop.lift);
      if (this.hop.t >= 1) this.hop = null;
    }
    this.last = view;

    // the journey camera hands over (and back) in one move
    if (this.mode === 'entering') { this.k = Math.min(1, this.k + dt / 1.6); if (this.k >= 1) { this.mode = 'explore'; gameStore.set({ mode: 'explore' }); } }
    if (this.mode === 'leaving') {
      this.k = Math.max(0, this.k - dt / 1.6);
      if (this.k <= 0) {
        this.mode = 'tour';
        this.avatar.object.visible = false;
        delete document.documentElement.dataset.jmode;
        dispatchEvent(new CustomEvent('journey:mode', { detail: 'tour' }));
        gameStore.set({ mode: 'tour' });
        return null;
      }
    }

    // checkpoints: arriving opens the card; walking well away closes it
    if (this.mode === 'explore' && !this.hop) {
      for (const c of this.checkpoints) {
        const d = Math.hypot(ps.pos[0] - c.pos[0], ps.pos[2] - c.pos[2]);
        if (d < c.radius && this.cardAt !== c.id) {
          this.cardAt = c.id;
          this.cardAct = ps.activity;
          const first = !this.discovered.has(c.id);
          this.discovered.add(c.id);
          gameStore.set({ card: c.id, discovered: [...this.discovered], toast: first ? `Discovered: ${c.name}` : null });
          if (first) this.toastT = time;
        }
        // the card gets out of the way once you ride off: a new activity (bike, skis, lift, climb, wing), or walking away
        const rideOff = this.cardAt === c.id && ps.activity !== 'foot' && ps.activity !== this.cardAct;
        if (this.cardAt === c.id && (d > c.radius * 1.8 || rideOff)) {
          if (gameStore.get().card === c.id) gameStore.set({ card: null });
          // riding off keeps the place marked (the card doesn't pop back while still in it) and fires once, so a card
          // reopened from the HUD stays open
          if (rideOff) this.cardAct = ps.activity; else this.cardAt = null;
        }
      }
      if (ui.toast && time - this.toastT > 3.5) gameStore.set({ toast: null });
    }

    gameStore.set({ activity: ps.activity, prompt: ps.prompt, can: ps.can });
    live.pos = ps.pos; live.yaw = ps.yaw; live.speed = ps.speed; live.activity = ps.activity;
    live.camYaw = yawOf(view.dir);
    live.alt = ps.pos[1] + this.assets.route.lakeAbs;
    return { view, k: this.k, lift: this.lift };
  }

  // ---- trails (TRAILS agent): game.json -> this.trails (trail / surface queries), this.obstacles (buildings, trees,
  // lakes) and the map layer in the world (pistes in winter, bike trails in summer, lift signs, windsocks, checkpoint
  // flags and beacons). Fetched at construction; the indexes are built in idle time so the tour never hitches.
  private trailsLayer: TrailsLayer | null = null;
  private worldObstacles: WorldObstacles | null = null;

  private trailsInit() {
    if (this.trailsLayer) return;
    const layer = new TrailsLayer(this.world.sunDir);
    this.trailsLayer = layer;
    this.world.gameLayer.add(layer.object);
    const idle = (f: () => void) => ('requestIdleCallback' in window ? requestIdleCallback(() => f(), { timeout: 3000 }) : setTimeout(f, 200));
    const groundAt = (x: number, z: number) => this.ground.groundAt(x, z);
    void loadGameData().then((data) => idle(() => {
      if (this.trailsLayer !== layer) return; // disposed meanwhile
      // roofs stand on the ground the building mesh was built on (world.terrain), as world.ts draws them
      const buildings = new Buildings(this.assets.osm?.buildings ?? [], (x, z) => this.world.terrain.groundAt(x, z));
      this.worldObstacles = new WorldObstacles(data, buildings, this.assets.route.trees);
      this.obstacles = this.worldObstacles;
      if (!data) return;
      this.trails = new TrailIndex(data, { groundAt, buildings });
      idle(() => { if (this.trailsLayer === layer) layer.build(data, this.checkpoints, groundAt, this.obstacles, this.assets.osm); });
    }));
  }

  private trailsTick(dt: number, time: number) {
    const season = this.season(), p = this.player.state.pos;
    if (this.worldObstacles) this.worldObstacles.season = season;
    this.trailsLayer?.update(dt, time, season, this.mode !== 'tour', this.k, p[0], p[2], (x, z) => this.ground.groundAt(x, z), gameStore.get().discovered);
  }

  private trailsDispose() {
    if (!this.trailsLayer) return;
    this.world.gameLayer.remove(this.trailsLayer.object);
    this.trailsLayer.dispose();
    this.trailsLayer = null;
  }
  // ---- end trails

  // ---- play terrain (TERRAIN agent): real 4 m ground (swissALTI3D) streamed around the player from the first Explore
  // on, and kept after leaving (the tour never loads it). Until the chunk under the player is in, they stand on the
  // far tile; when the ground there turns final they are set down on it again, but only while the camera is still
  // handing over or quick travel is flying (never mid-ride), so nothing visibly pops.
  private play: PlayTerrain | null = null;
  private playSettled = false;

  private terrainTick(time: number) {
    if (this.mode === 'tour') return;
    if (!this.play) this.play = new PlayTerrain(this.world);
    const ps = this.player.state, p = ps.pos;
    this.play.update(p[0], p[2]);
    const settled = this.play.settledAt(p[0], p[2]);
    if (settled && !this.playSettled && (this.mode === 'entering' || this.hop)) this.player.spawn(p, ps.yaw, this.w3(time), ps.activity);
    this.playSettled = settled;
  }
  // ---- end play terrain

  dispose() {
    this.trailsDispose(); // TRAILS
    this.play?.dispose(); this.play = null; // TERRAIN
    this.input.detach();
    this.world.gameLayer.remove(this.avatar.object);
    this.avatar.dispose();
    if (document.documentElement.dataset.jmode) delete document.documentElement.dataset.jmode;
  }
}

const idleInput = {
  move: [0, 0] as [number, number], boost: false, brake: false, jump: false,
  interact: false, switchActivity: false, map: false, back: false, reset: false, look: [0, 0] as [number, number], source: 'keyboard' as const,
};
