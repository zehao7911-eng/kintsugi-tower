// Serene Kyoto Pentatonic Koto Ambience + Authentic Tactile Hardwood & Chime Foley
const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12);

export class KyotoAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.started = false;
    this.tension = 0;
    this.nextNote = 0;
    this.step = 0;
    this.lastSlideAt = 0;
    this.lastCreakAt = 0;
  }

  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      const c = this.ctx;
      this.comp = c.createDynamicsCompressor();
      this.comp.threshold.value = -14;
      this.comp.ratio.value = 4;
      this.master = c.createGain();
      this.master.gain.value = this.muted ? 0 : 0.9;
      this.master.connect(this.comp);
      this.comp.connect(c.destination);

      this.musicBus = c.createGain();
      this.musicBus.gain.value = 0.22;
      this.musicBus.connect(this.master);

      this.sfx = c.createGain();
      this.sfx.gain.value = 0.96;
      this.sfx.connect(this.master);

      const len = c.sampleRate * 1.5;
      this.noiseBuf = c.createBuffer(1, len, c.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.9, this.ctx.currentTime, 0.03);
    return this.muted;
  }

  setTension(val) {
    this.tension = Math.max(0, Math.min(1, val));
  }

  _tone(freq, t, dur, { type = 'sine', gain = 0.16, attack = 0.004, glide = null, dest = null } = {}) {
    if (!this.ctx) return;
    const c = this.ctx;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (glide) o.frequency.exponentialRampToValueAtTime(Math.max(25, glide), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(dest || this.sfx);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  _noise(t, dur, { type = 'bandpass', freq = 1200, q = 1.6, gain = 0.18, sweep = null, dest = null } = {}) {
    if (!this.ctx) return;
    const c = this.ctx;
    const s = c.createBufferSource();
    s.buffer = this.noiseBuf;
    s.loop = true;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    if (sweep) f.frequency.exponentialRampToValueAtTime(sweep, t + dur);
    f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f);
    f.connect(g);
    g.connect(dest || this.sfx);
    s.start(t, Math.random());
    s.stop(t + dur + 0.04);
  }

  startMusic() {
    if (!this.ctx || this.started) return;
    this.started = true;
    this.nextNote = this.ctx.currentTime + 0.12;
    this.step = 0;
    this.timer = setInterval(() => this._schedule(), 55);
  }

  _schedule() {
    const c = this.ctx;
    // Hirajoshi Japanese Koto pentatonic scale (D, E, F, A, Bb) — serene, poetic, tense!
    const scale = [62, 64, 65, 69, 70, 74, 76, 77, 81];
    const pattern = [0, 3, 5, 4, 2, 3, 6, 5, 1, 3, 7, 4, 0, 4, 5, 8];
    const stepDur = 0.42 - this.tension * 0.12;
    while (this.nextNote < c.currentTime + 0.24) {
      const t = this.nextNote;
      const idx = pattern[this.step % pattern.length];
      const n = scale[idx];
      // Plucked Koto harmonic string
      this._tone(NOTE(n), t, 1.05, { type: 'triangle', gain: 0.16, attack: 0.004, dest: this.musicBus });
      this._tone(NOTE(n + 12), t, 0.45, { type: 'sine', gain: 0.055, attack: 0.003, dest: this.musicBus });
      if (this.step % 4 === 0) {
        // Deep resonant temple drone bass
        const bass = this.step % 8 === 0 ? 38 : 45;
        this._tone(NOTE(bass), t, 1.8, { type: 'sine', gain: 0.24, attack: 0.02, dest: this.musicBus });
      }
      if (this.tension > 0.52 && this.step % 2 === 1) {
        // Subtle tense Taiko heartbeat rim-tap when tower is shaky!
        this._tone(110, t, 0.12, { type: 'sine', gain: 0.14 * this.tension, glide: 65, dest: this.musicBus });
      }
      this.nextNote += stepDur;
      this.step++;
    }
  }

  woodTap(pitch = 1) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this._tone(420 * pitch, t, 0.075, { type: 'triangle', gain: 0.26, glide: 260 * pitch });
    this._noise(t, 0.04, { type: 'bandpass', freq: 1800 * pitch, q: 3.5, gain: 0.18 });
  }

  woodSlide(speed = 0.5) {
    if (!this.ctx) return;
    const now = performance.now();
    if (now - this.lastSlideAt < 70) return;
    this.lastSlideAt = now;
    const t = this.ctx.currentTime;
    const g = Math.min(0.18, 0.04 + speed * 0.12);
    this._noise(t, 0.08, { type: 'bandpass', freq: 720 + speed * 420, q: 2.2, gain: g });
  }

  woodCreak(intensity = 0.5) {
    if (!this.ctx) return;
    const now = performance.now();
    if (now - this.lastCreakAt < 260) return;
    this.lastCreakAt = now;
    const t = this.ctx.currentTime;
    this._tone(165 + intensity * 75, t, 0.22, { type: 'sawtooth', gain: 0.06 + intensity * 0.06, glide: 115 + intensity * 40 });
    this._noise(t, 0.18, { type: 'bandpass', freq: 520, q: 5.5, gain: 0.09 * intensity });
  }

  blockPop(special = 'normal') {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    // Crisp hollow wooden release pop
    this._tone(340, t, 0.11, { type: 'triangle', gain: 0.36, glide: 640 });
    this._noise(t, 0.06, { type: 'bandpass', freq: 2100, q: 2.8, gain: 0.22 });
    if (special === 'gold') {
      [74, 77, 81, 86].forEach((n, i) => this._tone(NOTE(n), t + i * 0.055, 0.75, { type: 'sine', gain: 0.16 }));
    } else if (special === 'jade') {
      [76, 81, 88].forEach((n, i) => this._tone(NOTE(n), t + i * 0.07, 0.9, { type: 'sine', gain: 0.15 }));
    } else if (special === 'crimson') {
      this._tone(190, t, 0.35, { type: 'sine', gain: 0.42, glide: 82 });
      [74, 81, 86].forEach((n, i) => this._tone(NOTE(n), t + 0.05 + i * 0.05, 0.65, { type: 'triangle', gain: 0.15 }));
    }
  }

  blockStack() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    // Deep, tactile lacquered-hardwood landing thock!
    this._tone(235, t, 0.12, { type: 'triangle', gain: 0.46, glide: 115 });
    this._noise(t, 0.05, { type: 'bandpass', freq: 1450, q: 3.0, gain: 0.24 });
  }

  templeChime() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [1174.6, 2349.3, 3520].forEach((f, i) => {
      this._tone(f, t, 1.4 - i * 0.25, { type: 'sine', gain: 0.22 / (i + 1) });
    });
  }

  coinTick(idx = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const notes = [74, 76, 77, 81, 82, 86, 88, 93];
    this._tone(NOTE(notes[Math.min(notes.length - 1, idx)]), t, 0.18, { type: 'sine', gain: 0.10 });
  }

  clack(strength = 0.7) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const p = 0.78 + Math.random() * 0.5;
    const g = Math.min(0.42, 0.08 + strength * 0.26);
    this._tone(310 * p, t, 0.085, { type: 'triangle', gain: g, glide: 155 * p });
    this._noise(t, 0.045, { type: 'bandpass', freq: 1650 * p, q: 3.2, gain: g * 0.75 });
  }

  waterSplash() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this._noise(t, 0.34, { type: 'bandpass', freq: 950, sweep: 280, q: 1.1, gain: 0.24 });
    this._tone(360, t, 0.16, { type: 'sine', gain: 0.16, glide: 120 });
  }

  collapseFanfare(won) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    // Deep dramatic Taiko drum boom
    this._tone(108, t, 0.55, { type: 'sine', gain: 0.72, glide: 42 });
    if (won) {
      [62, 69, 74, 77, 81, 86].forEach((n, i) => {
        this._tone(NOTE(n), t + 0.18 + i * 0.075, 0.85, { type: 'triangle', gain: 0.16 });
      });
      setTimeout(() => this.templeChime(), 260);
    } else {
      [69, 65, 64, 62].forEach((n, i) => {
        this._tone(NOTE(n), t + 0.22 + i * 0.16, 0.55, { type: 'triangle', gain: 0.14 });
      });
    }
  }
}
