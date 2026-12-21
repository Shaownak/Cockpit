/* Synthesised cockpit sound: a low engine bed that follows thrust, alert chimes, soft clicks.
   Nothing is loaded from a file; the audio context starts on the first key or touch. */
export class Sound {
  enabled = true;
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private engine: { gain: GainNode; filter: BiquadFilterNode; osc: OscillatorNode } | null = null;

  constructor(enabled: boolean) { this.enabled = enabled; }

  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return; }
    try {
      const ctx = new AudioContext();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = this.enabled ? 0.5 : 0;
      this.master.connect(ctx.destination);
      // engine bed: filtered noise plus a low hum
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) { last = last * 0.97 + (Math.random() * 2 - 1) * 0.03; d[i] = last * 3; }
      const src = ctx.createBufferSource();
      src.buffer = buf; src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass'; filter.frequency.value = 380; filter.Q.value = 0.6;
      const gain = ctx.createGain(); gain.gain.value = 0;
      const osc = ctx.createOscillator();
      osc.type = 'sine'; osc.frequency.value = 58;
      const og = ctx.createGain(); og.gain.value = 0.05;
      src.connect(filter); osc.connect(og); og.connect(filter);
      filter.connect(gain); gain.connect(this.master);
      src.start(); osc.start();
      this.engine = { gain, filter, osc };
    } catch { this.ctx = null; }
  }

  setEnabled(on: boolean) {
    this.enabled = on;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(on ? 0.5 : 0, this.ctx.currentTime, 0.1);
  }

  /* level 0 parked, 1..3 eco/cruise/max */
  engineLevel(level: number) {
    if (!this.ctx || !this.engine) return;
    const t = this.ctx.currentTime;
    const g = level === 0 ? 0.04 : 0.14 + level * 0.05;
    this.engine.gain.gain.setTargetAtTime(g, t, 0.6);
    this.engine.filter.frequency.setTargetAtTime(280 + level * 140, t, 0.8);
    this.engine.osc.frequency.setTargetAtTime(52 + level * 9, t, 0.8);
  }

  private tone(freq: number, at: number, dur: number, vol: number, type: OscillatorType = 'sine') {
    if (!this.ctx || !this.master) return;
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type; o.frequency.value = freq;
    const t0 = ctx.currentTime + at;
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(this.master);
    o.start(t0); o.stop(t0 + dur + 0.05);
  }

  click() { this.tone(1800, 0, 0.05, 0.08, 'square'); }
  caution() { this.tone(880, 0, 0.5, 0.22); this.tone(660, 0.18, 0.6, 0.2); }
  warning() { for (let i = 0; i < 3; i++) { this.tone(990, i * 0.32, 0.22, 0.2, 'triangle'); this.tone(740, i * 0.32 + 0.12, 0.2, 0.18, 'triangle'); } }
  advisory() { this.tone(1320, 0, 0.35, 0.12); }
  chord() { [523, 659, 784].forEach((f, i) => this.tone(f, i * 0.04, 1.2, 0.1)); }
  swell() { [392, 523, 659, 784, 1046].forEach((f, i) => this.tone(f, i * 0.09, 1.6, 0.09)); }
  data() { this.tone(2200, 0, 0.08, 0.05); }
  touchdown() { this.tone(70, 0, 0.6, 0.4, 'sine'); this.tone(110, 0.05, 0.4, 0.2, 'triangle'); }
}
