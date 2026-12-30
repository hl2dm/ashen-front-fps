// 全部音效以 WebAudio 即時合成，無外部音檔。
import { FEEL } from './feel';

export class AudioSys {
  ctx: AudioContext | null = null;
  master!: GainNode;
  sfx!: GainNode;
  noiseBuf!: AudioBuffer;
  volume = 0.8;
  muted = false;
  listenerPos = { x: 0, y: 0, z: 0 };

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -10; comp.ratio.value = 6;
    this.master.connect(comp).connect(ctx.destination);
    this.sfx = ctx.createGain();
    this.sfx.connect(this.master);
    const len = ctx.sampleRate * 2;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.startAmbience();
  }

  setMuted(m: boolean) { this.muted = m; if (this.ctx) this.master.gain.value = m ? 0 : this.volume; }
  setVolume(v: number) { this.volume = v; if (this.ctx && !this.muted) this.master.gain.value = v; }

  private now() { return this.ctx!.currentTime; }

  // 距離衰減與左右聲道
  private out(pos?: { x: number; y: number; z: number }, ref = 6): AudioNode | null {
    if (!this.ctx) return null;
    const g = this.ctx.createGain();
    if (pos) {
      const dx = pos.x - this.listenerPos.x, dy = pos.y - this.listenerPos.y, dz = pos.z - this.listenerPos.z;
      const d = Math.hypot(dx, dy, dz);
      g.gain.value = Math.min(1, ref / (ref + d * 0.9)) * (d > 90 ? 0 : 1);
      const p = this.ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, dx / (d + 0.001))) * 0.7;
      g.connect(p).connect(this.sfx);
    } else g.connect(this.sfx);
    return g;
  }

  private noise(dest: AudioNode, t: number, dur: number, gain: number, type: BiquadFilterType, freq: number, q = 1, freqEnd?: number) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(dest);
    src.start(t, Math.random());
    src.stop(t + dur + 0.05);
  }

  private tone(dest: AudioNode, t: number, dur: number, gain: number, f0: number, f1: number, type: OscillatorType = 'sine') {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(dest);
    o.start(t); o.stop(t + dur + 0.05);
  }

  // 槍聲。kind 決定音色；pitch 倍率用於末三發 +18%
  gunshot(kind: 'rifle' | 'smg' | 'shotgun' | 'garand' | 'bot', pitch = 1, pos?: { x: number; y: number; z: number }) {
    const o = this.out(pos, kind === 'bot' ? 8 : 6); if (!o) return;
    const t = this.now();
    const p = pitch * (0.97 + Math.random() * 0.06);
    if (kind === 'smg') {
      this.noise(o, t, 0.09, 0.9, 'bandpass', 1800 * p, 0.7, 500 * p);
      this.noise(o, t, 0.03, 0.7, 'highpass', 3500 * p);
      this.tone(o, t, 0.08, 0.6, 160 * p, 60, 'triangle');
      this.noise(o, t + 0.05, 0.25, 0.18, 'lowpass', 900, 0.5, 200);
    } else if (kind === 'shotgun') {
      this.noise(o, t, 0.28, 1.3, 'lowpass', 2600 * p, 0.6, 180);
      this.noise(o, t, 0.05, 0.8, 'highpass', 2500);
      this.tone(o, t, 0.25, 1.0, 110 * p, 38, 'sine');
      this.noise(o, t + 0.08, 0.5, 0.25, 'lowpass', 600, 0.5, 150);
    } else {
      // 步槍：尖銳爆裂 + 低頻 + 遠處回音
      this.noise(o, t, 0.16, 1.2, 'bandpass', 1400 * p, 0.6, 300);
      this.noise(o, t, 0.035, 0.9, 'highpass', 3000 * p);
      this.tone(o, t, 0.14, 0.8, 140 * p, 45, 'sine');
      this.noise(o, t + 0.09, 0.55, 0.22, 'lowpass', 700, 0.5, 160);
      this.noise(o, t + 0.22, 0.5, 0.1, 'bandpass', 500, 0.8, 200);
    }
  }

  // 01 拉栓四段
  boltStage(stage: number) {
    const o = this.out(); if (!o) return;
    const t = this.now();
    const pv = 0.95 + Math.random() * 0.1;
    if (stage === 0) { // 抬拉
      this.noise(o, t, 0.05, 0.35, 'bandpass', 2600 * pv, 3);
      this.tone(o, t, 0.04, 0.15, 1800 * pv, 1200, 'square');
    } else if (stage === 1) { // 後拉退殼 90 ms
      const d = FEEL.bolt.clickMs / 1000;
      this.noise(o, t, d, 0.45, 'bandpass', 3200 * pv, 2, 1800);
      this.tone(o, t + 0.02, d * 0.8, 0.12, 2400 * pv, 1500, 'triangle');
    } else if (stage === 2) { // 前推
      this.noise(o, t, 0.07, 0.35, 'bandpass', 1500 * pv, 1.5, 2600);
    } else { // 鎖定 180 ms
      const d = FEEL.bolt.lockMs / 1000;
      this.noise(o, t, 0.04, 0.6, 'bandpass', 2100 * pv, 3);
      this.tone(o, t, d, 0.18, 1300 * pv, 900, 'triangle');
      this.noise(o, t + 0.03, d - 0.03, 0.15, 'bandpass', 900, 2);
    }
  }

  // 04 空倉脆響 3.4 kHz
  dryFire() {
    const o = this.out(); if (!o) return;
    const t = this.now();
    const f = FEEL.lowAmmo.dryClickHz;
    this.tone(o, t, 0.05, 0.35, f, f * 0.8, 'square');
    this.tone(o, t, 0.07, 0.2, f * 1.5, f * 1.2, 'sine');
    this.noise(o, t, 0.03, 0.4, 'bandpass', f, 4);
  }

  // 02 彈殼落地
  shellBounce(mat: 'stone' | 'wood' | 'dirt', pos?: { x: number; y: number; z: number }, strength = 1) {
    const o = this.out(pos, 3); if (!o) return;
    const t = this.now();
    const pv = 1 + (Math.random() * 2 - 1) * FEEL.shell.pitchVar;
    if (mat === 'dirt') {
      this.noise(o, t, 0.05, 0.12 * strength, 'lowpass', 1200 * pv);
      return;
    }
    const base = (mat === 'wood' ? 2600 : 3800) * pv;
    this.tone(o, t, 0.12 * strength + 0.03, 0.12 * strength, base, base * 0.97, 'sine');
    this.tone(o, t, 0.08, 0.06 * strength, base * 1.52, base * 1.5, 'sine');
    this.noise(o, t, 0.015, 0.15 * strength, 'highpass', 5000);
  }

  // 10 換彈分段音
  reloadStage(stage: number, kind: string) {
    const o = this.out(); if (!o) return;
    const t = this.now();
    if (stage === 0) { // 退彈匣
      this.noise(o, t, 0.05, 0.4, 'bandpass', 1800, 2);
      this.tone(o, t + 0.03, 0.08, 0.12, 900, 500, 'triangle');
    } else if (stage === 1) { // 插彈匣
      this.noise(o, t, 0.06, 0.5, 'bandpass', 1200, 2);
      this.tone(o, t, 0.06, 0.2, 500, 300, 'square');
    } else { // 拉栓／釋放
      if (kind === 'bolt') { this.boltStage(1); this.boltStage(3); }
      else { this.noise(o, t, 0.05, 0.5, 'bandpass', 2400, 3); this.noise(o, t + 0.06, 0.05, 0.45, 'bandpass', 1600, 3); }
    }
  }

  pump() {
    const o = this.out(); if (!o) return;
    const t = this.now();
    this.noise(o, t, 0.07, 0.45, 'bandpass', 1400, 2, 900);
    this.noise(o, t + 0.16, 0.07, 0.5, 'bandpass', 1100, 2, 1800);
  }

  footstep(mat: 'stone' | 'wood' | 'dirt', run: boolean, pos?: { x: number; y: number; z: number }) {
    const o = this.out(pos, 4); if (!o) return;
    const t = this.now();
    const pv = 0.9 + Math.random() * 0.2;
    const g = (run ? 0.5 : 0.32) * (pos ? 1 : 0.8);
    if (mat === 'wood') {
      this.noise(o, t, 0.09, g, 'bandpass', 700 * pv, 1.2, 300);
      this.tone(o, t, 0.08, g * 0.4, 180 * pv, 90, 'sine');
    } else if (mat === 'dirt') {
      this.noise(o, t, 0.1, g, 'lowpass', 900 * pv, 0.8, 300);
    } else {
      this.noise(o, t, 0.07, g, 'bandpass', 1600 * pv, 0.9, 500);
      this.tone(o, t, 0.05, g * 0.3, 120 * pv, 70, 'sine');
    }
  }

  // 09 命中材質音
  impact(mat: string, pos?: { x: number; y: number; z: number }) {
    const o = this.out(pos, 5); if (!o) return;
    const t = this.now();
    const pv = 0.9 + Math.random() * 0.2;
    if (mat === 'wood') {
      this.noise(o, t, 0.08, 0.6, 'bandpass', 900 * pv, 1.5, 400);
      this.tone(o, t, 0.06, 0.2, 300 * pv, 150, 'triangle');
    } else if (mat === 'metal') {
      this.noise(o, t, 0.03, 0.5, 'highpass', 3000);
      this.tone(o, t, 0.25, 0.25, 2200 * pv, 2100, 'sine');
      this.tone(o, t, 0.15, 0.15, 3300 * pv, 3200, 'sine');
    } else if (mat === 'flesh') {
      this.noise(o, t, 0.09, 0.7, 'lowpass', 700 * pv, 1, 200);
      this.tone(o, t, 0.07, 0.3, 150, 60, 'sine');
    } else if (mat === 'dirt' || mat === 'sand') {
      this.noise(o, t, 0.1, 0.5, 'lowpass', 1000 * pv, 0.8, 300);
    } else if (mat === 'glass') {
      this.noise(o, t, 0.2, 0.5, 'highpass', 4000);
    } else {
      this.noise(o, t, 0.07, 0.6, 'bandpass', 2000 * pv, 1, 600);
      this.tone(o, t, 0.04, 0.15, 400, 200, 'triangle');
    }
  }

  // 07 子彈擦過的音爆
  crack(pos?: { x: number; y: number; z: number }) {
    const o = this.out(pos, 4); if (!o) return;
    const t = this.now();
    this.noise(o, t, 0.05, 0.7, 'highpass', 2500, 1, 1200);
    this.noise(o, t + 0.01, 0.08, 0.3, 'bandpass', 1800, 2, 600);
  }

  hitMarker(head: boolean) {
    const o = this.out(); if (!o) return;
    const t = this.now();
    this.tone(o, t, 0.04, 0.18, head ? 1800 : 1200, head ? 1600 : 1100, 'square');
  }

  pain(pos?: { x: number; y: number; z: number }, death = false) {
    const o = this.out(pos, 6); if (!o) return;
    const t = this.now();
    const base = 130 + Math.random() * 40;
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(base * 1.3, t);
    osc.frequency.exponentialRampToValueAtTime(base * (death ? 0.6 : 0.9), t + (death ? 0.6 : 0.25));
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass'; f.frequency.value = 700; f.Q.value = 1.2;
    const g = ctx.createGain();
    const d = death ? 0.7 : 0.28;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(death ? 0.35 : 0.25, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    osc.connect(f).connect(g).connect(o);
    osc.start(t); osc.stop(t + d + 0.05);
  }

  explosion(pos?: { x: number; y: number; z: number }) {
    const o = this.out(pos, 14); if (!o) return;
    const t = this.now();
    this.noise(o, t, 1.2, 1.6, 'lowpass', 1800, 0.5, 80);
    this.tone(o, t, 0.6, 1.2, 90, 28, 'sine');
    this.noise(o, t + 0.05, 0.3, 0.6, 'bandpass', 600, 0.7, 150);
    this.noise(o, t + 0.3, 1.5, 0.3, 'lowpass', 400, 0.5, 100);
  }

  grenadeBounce(pos?: { x: number; y: number; z: number }) {
    const o = this.out(pos, 4); if (!o) return;
    const t = this.now();
    this.tone(o, t, 0.08, 0.2, 1500, 1400, 'sine');
    this.noise(o, t, 0.03, 0.2, 'bandpass', 2500, 2);
  }

  playerHurt() {
    const o = this.out(); if (!o) return;
    const t = this.now();
    this.tone(o, t, 0.2, 0.3, 110, 70, 'sine');
    this.noise(o, t, 0.12, 0.3, 'lowpass', 500);
  }

  breath() {
    const o = this.out(); if (!o) return;
    const t = this.now();
    this.noise(o, t, 0.9, 0.08, 'bandpass', 600, 0.8, 400);
    this.noise(o, t + 1.2, 1.1, 0.07, 'bandpass', 450, 0.8, 350);
  }

  uiClick() {
    const o = this.out(); if (!o) return;
    const t = this.now();
    this.noise(o, t, 0.04, 0.3, 'bandpass', 2000, 3);
  }

  weaponSwitch() {
    const o = this.out(); if (!o) return;
    const t = this.now();
    this.noise(o, t, 0.08, 0.3, 'bandpass', 1200, 1.5);
    this.noise(o, t + 0.12, 0.05, 0.3, 'bandpass', 2200, 3);
  }

  private startAmbience() {
    const ctx = this.ctx!;
    // 風聲
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf; src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = 380;
    const g = ctx.createGain(); g.gain.value = 0.12;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07;
    const lg = ctx.createGain(); lg.gain.value = 0.06;
    lfo.connect(lg).connect(g.gain); lfo.start();
    src.connect(f).connect(g).connect(this.master);
    src.start();
    // 遠處砲聲
    const boom = () => {
      if (!this.ctx) return;
      const t = this.now();
      const o = ctx.createGain(); o.gain.value = 0.25 + Math.random() * 0.2; o.connect(this.master);
      this.noise(o, t, 2.2, 0.8, 'lowpass', 220, 0.5, 50);
      this.tone(o, t, 1.2, 0.5, 60, 25, 'sine');
      setTimeout(boom, 6000 + Math.random() * 12000);
    };
    setTimeout(boom, 3000);
  }
}
