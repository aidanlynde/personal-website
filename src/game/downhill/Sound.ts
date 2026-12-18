import type { Run } from './Run';

// Created only from a click. One filtered wind loop and a short repeating
// ratchet sample, with a pitch ladder for consecutive gates.
export class RideSound {
  private ctx = new AudioContext();
  private wind = this.ctx.createGain();
  private wheel = this.ctx.createGain();
  private ratchet = this.ctx.createBufferSource();
  private filter = this.ctx.createBiquadFilter();
  private hits = 0;
  private airborne = false;
  private finished = false;

  constructor() {
    const ctx = this.ctx;
    const loop = (source: AudioBufferSourceNode, gain: GainNode, ticks: boolean) => {
      const buf = ctx.createBuffer(1, Math.round(ctx.sampleRate * (ticks ? .025 : 2)), ctx.sampleRate);
      const samples = buf.getChannelData(0);
      for (let i = 0; i < samples.length; i++) {
        samples[i] = (Math.random() * 2 - 1) * (ticks ? Math.exp(-i / 37) : 1);
      }
      source.buffer = buf;
      source.loop = true;
      gain.gain.value = 0;
      source.connect(gain);
      gain.connect(ticks ? ctx.destination : this.filter);
      source.start();
    };
    this.filter.connect(ctx.destination);
    loop(ctx.createBufferSource(), this.wind, false);
    loop(this.ratchet, this.wheel, true);
  }

  private ping(hz: number, at: number) {
    const osc = this.ctx.createOscillator(), gain = this.ctx.createGain();
    osc.frequency.value = hz;
    gain.gain.setValueAtTime(.05, at);
    gain.gain.exponentialRampToValueAtTime(.0001, at + .32);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(at);
    osc.stop(at + .33);
  }

  update(run: Run) {
    const t = this.ctx.currentTime;
    const speed = run.phase === 'riding' ? run.speed / 32 : 0;
    this.wind.gain.setTargetAtTime(.22 * speed * speed, t, .09);
    this.filter.frequency.setTargetAtTime(260 + speed * 960, t, .08);
    this.ratchet.playbackRate.setTargetAtTime(.25 + speed * 1.6, t, .04);
    this.wheel.gain.setTargetAtTime(run.air ? 0 : speed * (run.rough ? .14 : .046), t, .02);
    if (run.hits > this.hits) this.ping(480 * 2 ** (Math.min(7, run.chain) / 7), t);
    if (this.airborne && !run.air && speed) this.ping(82, t);
    if (!this.finished && run.phase === 'finished') [523,659,784,1047].forEach((f,i) => this.ping(f,t+i*.09));
    this.hits = run.hits;
    this.airborne = run.air > .02;
    this.finished = run.phase === 'finished';
  }

  dispose() { void this.ctx.close(); }
}
