// Explore mode: the loop that ties the player, the camera, the avatar, trails, checkpoints and the HUD together.
// The Stage calls update() every frame. In tour mode it returns null and the journey camera runs as before. Entering
// and leaving blend the two cameras in one continuous move (with a paper dissolve for distant moves), and quick travel flies the
// camera over the map to the new place.
import type { CamState } from '../journey/camera';
import type { Assets } from '../journey/data';
import type { World } from '../journey/world';
import { stationSpawn } from './stations';
import { SUMMIT_YAW } from './hornli';
import { rampHeight } from './jumps';
import { Run } from './downhill/Run';
import { makeTrack } from './downhill/Track';
import { Avatar } from './avatar/Avatar';
import { ChaseCamera } from './camera';
import { buildCheckpoints, shouldAutoRead } from './checkpoints';
import { Input } from './input';
import { Player } from './player/Player';
import { commands, gameStore, live, mapContext } from './store';
import type { CamView, Checkpoint, Ground, Obstacles, Season, Trails, Vec3, World3 } from './types';
import { yawOf } from './types';
import { blendViews, hopLift } from './view';
import { Buildings, loadGameData, TrailIndex, TrailsLayer, WorldObstacles } from './trails'; // TRAILS
import { PlayTerrain } from './terrain/PlayTerrain'; // TERRAIN

const norm = (a: Vec3): Vec3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export type GameFrame = { view: CamView; /** 0 = journey camera .. 1 = game camera */ k: number; lift: number; opacity: number };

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
  private liftFade = 0;
  private boarding = 0;
  private stationArrival: Vec3 | null = null;
  private cardAt: string | null = null;
  private destination: string | null = null;
  private remote = false;
  private reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  onEnter: (() => string | undefined) | null = null;
  onLeave: ((chapter?: string) => Vec3) | null = null;

  constructor(private world: World, private assets: Assets, private season: () => Season) {
    const t = world.terrain;
    this.ground = {
      groundAt: (x, z) => t.groundAt(x, z) + rampHeight(x, z),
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
    gameStore.set({ run: null, mode: 'tour', card: null, nearby: null, helpOpen: false, traveling: false, mapOpen: false, prompt: null, discovered: [] });
    // ---- end HUD map context
    // the trails, lifts and obstacles (game.json, ~1 MB) load only once Explore is about to be used: never for the tour
  }

  // Gameplay follows the selected season immediately while the renderer fades between seasons.
  private w3(time: number): World3 { return { ground: this.ground, trails: this.trails, obstacles: this.obstacles, season: this.season(), time, camYaw: this.camera.yaw }; }

  /** A visible chapter has a designated checkpoint. Between chapters, use the trail under the camera. */
  enter(tour: CamState, time: number, fly = false) {
    if (this.mode !== 'tour') return;
    const chapter = this.onEnter?.();
    const place = fly ? 'summit' : chapter === 'title' ? 'stellisee' : chapter;
    const checkpoint = this.checkpoints.find(c => c.id === place || (!fly && c.chapter === chapter));
    this.destination = checkpoint?.id ?? null;
    this.cardAt = null;
    this.playSettled = false;
    this.stationArrival = null;
    this.trailsInit();
    const jc = this.world.jc, p = jc.trailAt(tour.s);
    const ahead = jc.trailAt(tour.s + 8);
    const d: Vec3 = [ahead[0] - p[0], 0, ahead[2] - p[2]];
    const yaw = Math.hypot(d[0], d[2]) > 0.5 ? yawOf(d) : yawOf(tour.dir);
    const spawn = checkpoint ? this.openSpawn(checkpoint.spawn.pos, checkpoint.spawn.yaw) : { pos: p, yaw };
    this.player.spawn(spawn.pos, spawn.yaw, this.w3(time));
    live.summitRun = fly && checkpoint?.id === 'summit';
    if (live.summitRun) {
      this.destination = null;
      // Aim down Hörnli toward Hirli, allowing for lateral wind.
      this.player.launchSummit(this.w3(time), this.season() === 'winter' ? SUMMIT_YAW : null);
    }
    this.camera.snap(this.player.state, this.ground);
    const distance = Math.hypot(tour.pos[0] - spawn.pos[0], tour.pos[2] - spawn.pos[2]);
    this.remote = distance > 350;
    this.lift = hopLift(distance);
    this.mode = 'entering';
    this.input.attach();
    this.input.reset();
    this.avatar.object.visible = true;
    document.documentElement.dataset.jmode = 'explore';
    dispatchEvent(new CustomEvent('journey:mode', { detail: 'explore' }));
    gameStore.set({ mode: 'entering', card: null, nearby: null, helpOpen: false, traveling: false, mapOpen: false });
  }

  leave(chapter?: string) {
    if (this.mode === 'tour' || this.mode === 'leaving') return;
    const target = this.onLeave?.(chapter);
    if (target && this.mode === 'explore') {
      const p = this.player.state.pos;
      const distance = Math.hypot(target[0] - p[0], target[2] - p[2]);
      this.remote = distance > 350;
      this.lift = hopLift(distance);
    }
    this.destination = this.cardAt = null;
    this.hop = null;
    this.mode = 'leaving';
    this.input.detach();
    gameStore.set({ mode: 'leaving', card: null, nearby: null, helpOpen: false, traveling: false, mapOpen: false, prompt: null });
  }

  /** Quick travel: put the player at a checkpoint and fly the camera there over the map. */
  travel(id: string, time: number) {
    const c = this.checkpoints.find((x) => x.id === id);
    if (!c || this.mode !== 'explore') return;
    this.moveTo(this.openSpawn(c.spawn.pos, c.spawn.yaw), time, id);
  }

  private moveTo(sp: { pos: Vec3; yaw: number }, time: number, destination: string | null, activity: 'foot' | 'ski' = 'foot') {
    this.stationArrival = null;
    this.destination = destination;
    this.playSettled = false;
    const from = this.last;
    this.avatar.resetCrash();
    live.summitRun = false;
    this.player.spawn(sp.pos, sp.yaw, this.w3(time), activity);
    this.camera.snap(this.player.state, this.ground);
    if (from) {
      const d = Math.hypot(from.pos[0] - sp.pos[0], from.pos[2] - sp.pos[2]);
      this.hop = { from, t: 0, dur: this.reduced ? 0.001 : 0.68, lift: hopLift(d) };
    }
    this.cardAt = null;
    gameStore.set({ mapOpen: false, card: null, traveling: !!this.hop, nearby: null });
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

  private read(id: string) {
    this.cardAt = id;
    this.discovered.add(id);
    this.input.reset();
    gameStore.set({ card: id, nearby: id, discovered: [...this.discovered], traveling: false });
  }

  private run: Run | null = null;
  private track?: ReturnType<typeof makeTrack>;
  private pauseOnBlur = () => {
    if (this.run?.phase === 'riding') this.run.phase = 'paused';
  };

  // Preserve the entire free-roam player and camera while racing.
  private startRun(restart = false) {
    if (!this.track) {
      this.track = makeTrack();
      this.world.gameLayer.add(this.track);
    }
    this.track.visible = true;
    this.avatar.resetCrash();
    this.run = new Run();
    if (restart) this.run.phase = 'riding';
    this.avatar.setGround(this.run.ground);
    addEventListener('blur', this.pauseOnBlur);
    gameStore.set({ run: this.run, card: null, mapOpen: false, helpOpen: false, nearby: null, prompt: null });
  }

  private quitRun() {
    this.avatar.resetCrash();
    this.run = null;
    if (this.track) this.track.visible = false;
    this.avatar.setGround(this.ground);
    removeEventListener('blur', this.pauseOnBlur);
    this.input.reset();
    gameStore.set({ run: null });
  }

  private toggleRun(run: Run) {
    if (run.phase === 'crashed') return;
    if (run.phase === 'finished') this.startRun(true);
    else run.phase = run.phase === 'riding' ? 'paused' : 'riding';
  }

  private command(time: number, tour: () => CamState) {
    for (const c of commands.drain()) {
      const ui = gameStore.get();
      if (c.type === 'prefetch') this.trailsInit();
      else if (c.type === 'enter') this.enter(tour(), time, c.fly);
      else if (this.run) {
        if (c.type === 'quitRun') this.quitRun();
        else if (c.type === 'restart') this.startRun(true);
        else if (c.type === 'toggleRun') this.toggleRun(this.run);
      }
      else if (c.type === 'leave') this.leave(c.chapter);
      else if (this.mode !== 'explore' || this.hop) continue;
      else if (c.type === 'run' && this.season() === 'summer') this.startRun();
      else if (ui.card) {
        if (c.type === 'closeCard') gameStore.set({ card: null });
        else if (c.type === 'travel') this.travel(c.checkpoint, time);
      } else if (ui.helpOpen) {
        if (c.type === 'help') gameStore.set({ helpOpen: c.open });
      } else if (c.type === 'map') gameStore.set({ mapOpen: c.open });
      else if (c.type === 'station') {
        const lift = this.trails?.data.lifts.find(l => l.id === c.id && l.seasons.includes(this.season()));
        if (!lift) continue;
        const sp = stationSpawn(lift, c.end);
        const ski = c.end === 'top' && this.season() === 'winter';
        const hirli = ski && lift.name === 'Hirli';
        this.moveTo(sp, time, null, ski ? 'ski' : 'foot');
        live.summitRun = hirli;
        this.stationArrival = sp.pos;
        if (c.end === 'bottom') this.player.preferredLift = lift.id;
      }
      else if (c.type === 'travel') this.travel(c.checkpoint, time);
      else if (ui.mapOpen) continue;
      else if (c.type === 'help') gameStore.set({ helpOpen: c.open });
      else if (c.type === 'read' && ui.nearby) this.read(ui.nearby);
      else if (c.type === 'activity') this.player.setActivity(c.activity, this.w3(time));
      if (c.type !== 'activity' && c.type !== 'prefetch') this.input.reset();
    }
  }

  /** One frame. Returns the game camera and how far to blend to it, or null while the journey has the camera. */
  update(dt: number, time: number, tour: () => CamState): GameFrame | null {
    this.command(time, tour);
    if (this.run && this.season() === 'winter') this.quitRun();
    if (this.run) {
      this.input.poll();
      const input = this.input.state;
      if (input.reset) this.startRun(true);
      else if (input.back && ['ready', 'finished', 'crashed'].includes(this.run.phase)) this.quitRun();
      else if (input.back || (input.interact && this.run.phase !== 'riding')) this.toggleRun(this.run);
      else if (this.run.restartDue) {
        this.input.reset();
        this.startRun();
        this.input.poll();
      }
      if (this.run) {
        const run = this.run;
        this.trailsTick(dt, time);
        this.terrainTick(time);
        run.update(dt, input);
        if (this.track) this.track.material.uniforms.rider.value = run.d;
        this.avatar.update(run.pose, dt, time);
        live.pos = run.pose.pos;
        live.alt = run.pose.pos[1] + this.assets.route.lakeAbs;
        live.speed = run.speed;
        live.activity = 'bike';
        return { view: run.view(this.reduced), k: 1, lift: 0, opacity: this.reduced ? 1 : Math.max(0, Math.min(1, (1.25 - run.crashTime) * 4)) };
      }
    }
    this.trailsTick(dt, time); // TRAILS
    this.terrainTick(time); // TERRAIN
    if (this.mode === 'tour') return null;
    const w3 = this.w3(time);
    const ui = gameStore.get();

    const wasRiding = this.player.state.activity === 'lift';
    let playing = this.mode === 'explore' && !this.hop && !ui.mapOpen && !ui.card && !ui.helpOpen;
    if (this.mode !== 'leaving') {
      this.input.poll();
      const inp = this.input.state;
      if (inp.back && !this.hop) {
        if (ui.mapOpen || ui.card || ui.helpOpen) gameStore.set({ mapOpen: false, card: null, helpOpen: false });
        else this.leave();
        playing = false;
      } else if (inp.map && !ui.card && !ui.helpOpen && this.mode === 'explore' && !this.hop) {
        gameStore.set({ mapOpen: !ui.mapOpen });
        playing = false;
      }
      if (!playing) {
        this.boarding = 0;
        this.input.reset();
      } else {
        // Ease the current view out before changing the rider and camera.
        if (!this.reduced && inp.interact && this.player.atLift && !this.boarding) this.boarding = .2;
        if (this.boarding) {
          this.boarding = Math.max(0, this.boarding-dt);
          if (!this.boarding) this.player.setActivity('lift', w3);
        } else this.player.update(dt, inp, w3);
      }
    }
    const ps = this.player.state;
    const riding = ps.activity === 'lift';
    if (wasRiding !== riding) {
      this.camera.snap(ps, this.ground);
      this.liftFade = this.reduced ? 0 : .4;
      if (!riding) this.stationArrival = [...ps.pos];
    }
    const current = gameStore.get();
    const paused = !!(current.card || current.mapOpen || current.helpOpen);
    if (!paused) this.avatar.update(ps.pose, dt, time);
    let view = paused && this.last ? this.last : this.camera.update(dt, ps, playing ? this.input.state : idleInput, this.ground);
    let opacity = this.boarding ? this.boarding/.2 : 1;
    if (this.hop) {
      this.hop.t += dt / this.hop.dur;
      const t = Math.min(1, this.hop.t);
      // Keep local hops continuous. Distant jumps change view under a short wash of paper
      // instead of racing the camera through intervening mountains.
      if (this.hop.lift > hopLift(350)) {
        opacity = paperOpacity(t);
        if (t < 0.5) view = this.hop.from;
      } else view = blendViews(this.hop.from, view, t, this.hop.lift);
      if (this.hop.t >= 1) {
        this.hop = null;
        if (!this.destination) gameStore.set({ traveling: false });
      }
    }
    if (this.liftFade > 0) {
      opacity *= Math.max(0, 1 - this.liftFade/.3);
      this.liftFade -= dt;
    }
    if (riding && !this.reduced) opacity *= Math.min(1, this.player.liftRemaining/.32);
    this.last = view;

    // the journey camera hands over (and back) in one move
    const step = this.reduced ? 1 : dt / (this.remote ? 0.68 : 0.9);
    if (this.mode === 'entering') { this.k = Math.min(1, this.k + step); if (this.k >= 1) { this.mode = 'explore'; gameStore.set({ mode: 'explore' }); } }
    if (this.mode === 'leaving') {
      this.k = Math.max(0, this.k - step);
      if (this.k <= 0) {
        this.mode = 'tour';
        this.avatar.object.visible = false;
        delete document.documentElement.dataset.jmode;
        dispatchEvent(new CustomEvent('journey:mode', { detail: 'tour' }));
        gameStore.set({ mode: 'tour' });
        return null;
      }
    }

    if (this.mode === 'explore' && !this.hop && !paused) {
      // Explicit travel owns its arrival, even when the spawn was nudged outside the trigger.
      const destination = this.destination;
      this.destination = null;
      if (destination) this.read(destination);
      else {
        const near = this.checkpoints.find(c => Math.hypot(ps.pos[0] - c.pos[0], ps.pos[2] - c.pos[2]) <
          c.radius * (this.cardAt === c.id ? 1.35 : 1));
        if (!near) this.cardAt = null;
        const arrival = this.stationArrival;
        if (arrival && Math.hypot(ps.pos[0]-arrival[0],ps.pos[2]-arrival[2]) > 40) this.stationArrival = null;
        if (!this.stationArrival && near && shouldAutoRead(near.id, this.discovered, ps)) this.read(near.id);
        else gameStore.set({ nearby: near?.id ?? null });
      }
    }

    gameStore.set({ activity: ps.activity, prompt: ps.prompt, can: ps.can });
    live.pos = ps.pos; live.yaw = ps.yaw; live.speed = ps.speed; live.activity = ps.activity;
    live.camYaw = yawOf(view.dir);
    live.diving = !!ps.pose.wing?.diving;
    if (ps.activity === 'glide') {
      const [x, y, z] = ps.pos;
      live.clearance = Math.max(0, y - Math.max(this.ground.groundAt(x,z), this.obstacles?.roofAt(x,z) ?? -Infinity));
    }
    live.alt = ps.pos[1] + this.assets.route.lakeAbs;
    if (this.remote && this.mode !== 'explore') opacity = paperOpacity(this.k);
    return { view, k: this.remote ? Math.round(this.k) : this.k, lift: this.lift, opacity };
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
      mapContext.trailsReady();
      idle(() => { if (this.trailsLayer === layer) layer.build(data, this.checkpoints, (x, z) => this.world.terrain.groundAt(x, z), this.obstacles); });
    }));
  }

  private trailsTick(dt: number, time: number) {
    const season = this.season(), p = this.player.state.pos;
    if (this.worldObstacles) this.worldObstacles.season = season;
    this.trailsLayer?.update(dt, time, season, !this.run && this.mode !== 'tour', this.k, p[0], p[2], (x, z) => this.world.terrain.groundAt(x, z), gameStore.get().discovered, this.player.state.activity === 'lift');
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
    if (this.run) {
      const p = this.run.pose.pos;
      this.play.update(p[0], p[2]);
      return;
    }
    const ps = this.player.state, p = ps.pos;
    this.play.update(p[0], p[2]);
    const settled = this.play.settledAt(p[0], p[2]);
    if (settled && !this.playSettled && ps.activity !== 'glide' && (this.mode === 'entering' || this.hop || (gameStore.get().card && ps.activity === 'foot' && ps.speed === 0))) {
      const preferred = this.player.preferredLift;
      this.player.spawn(p, ps.yaw, this.w3(time), ps.activity);
      this.player.preferredLift = preferred;
    }
    this.playSettled = settled;
  }
  // ---- end play terrain

  dispose() {
    removeEventListener('blur', this.pauseOnBlur);
    if (this.track) {
      this.world.gameLayer.remove(this.track);
      this.track.geometry.dispose();
      this.track.material.dispose();
    }
    this.trailsDispose(); // TRAILS
    this.play?.dispose(); this.play = null; // TERRAIN
    this.input.detach();
    this.world.gameLayer.remove(this.avatar.object);
    this.avatar.dispose();
    if (document.documentElement.dataset.jmode) delete document.documentElement.dataset.jmode;
  }
}

function paperOpacity(t: number) {
  const x = Math.min(1, Math.abs(2 * t - 1));
  return x * x * (3 - 2 * x);
}

const idleInput = {
  move: [0, 0] as [number, number], boost: false, brake: false, jump: false,
  interact: false, switchActivity: false, map: false, back: false, reset: false, look: [0, 0] as [number, number], source: 'keyboard' as const,
};
