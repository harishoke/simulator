export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private oscA: OscillatorNode | null = null;
  private oscB: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private tyreGain: GainNode | null = null;
  private indicatorTimer = 0;
  private indicatorSide = 0;
  muted = false;
  started = false;

  async start(): Promise<void> {
    if (this.started) {
      if (this.ctx && this.ctx.state === 'suspended') await this.ctx.resume();
      return;
    }
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    let ctx: AudioContext;
    try {
      ctx = new Ctor();
    } catch {
      return;
    }
    this.ctx = ctx;
    this.started = true;

    const master = ctx.createGain();
    master.gain.value = 0.55;
    master.connect(ctx.destination);
    this.master = master;

    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 620;
    engineFilter.Q.value = 6;
    const engineGain = ctx.createGain();
    engineGain.gain.value = 0.0001;
    engineFilter.connect(engineGain);
    engineGain.connect(master);
    this.engineFilter = engineFilter;
    this.engineGain = engineGain;

    const oscA = ctx.createOscillator();
    oscA.type = 'sawtooth';
    oscA.frequency.value = 60;
    const oscB = ctx.createOscillator();
    oscB.type = 'square';
    oscB.frequency.value = 42;
    const subGain = ctx.createGain();
    subGain.gain.value = 0.35;
    oscA.connect(engineFilter);
    oscB.connect(subGain);
    subGain.connect(engineFilter);
    oscA.start();
    oscB.start();
    this.oscA = oscA;
    this.oscB = oscB;

    const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    noise.loop = true;
    const bandpass = ctx.createBiquadFilter();
    bandpass.type = 'bandpass';
    bandpass.frequency.value = 2100;
    bandpass.Q.value = 2.4;
    const tyreGain = ctx.createGain();
    tyreGain.gain.value = 0.0001;
    noise.connect(bandpass);
    bandpass.connect(tyreGain);
    tyreGain.connect(master);
    noise.start();
    this.tyreGain = tyreGain;
  }

  setMuted(value: boolean): void {
    this.muted = value;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(value ? 0 : 0.55, this.ctx.currentTime, 0.05);
    }
  }

  update(dt: number, rpm: number, throttle: number, slip: number, speed: number): void {
    if (!this.ctx || !this.engineGain || !this.engineFilter || !this.oscA || !this.oscB) return;
    const now = this.ctx.currentTime;
    const base = 34 + (rpm / 7200) * 190;
    this.oscA.frequency.setTargetAtTime(base, now, 0.04);
    this.oscB.frequency.setTargetAtTime(base * 0.51, now, 0.05);
    this.engineFilter.frequency.setTargetAtTime(430 + throttle * 1450 + (rpm / 7200) * 800, now, 0.06);
    const load = 0.055 + throttle * 0.075 + Math.min(0.05, speed / 3200);
    this.engineGain.gain.setTargetAtTime(load, now, 0.07);

    if (this.tyreGain) {
      const squeal = Math.min(0.24, slip * 0.3);
      this.tyreGain.gain.setTargetAtTime(squeal, now, 0.05);
    }

    if (this.indicatorTimer > 0) {
      this.indicatorTimer -= dt;
      if (this.indicatorTimer <= 0) this.click();
    }
  }

  setIndicator(active: boolean): void {
    if (active && this.indicatorTimer <= 0) this.indicatorTimer = 0.62;
    if (!active) this.indicatorTimer = 0;
  }

  private click(): void {
    if (!this.ctx || !this.master) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.value = this.indicatorSide ? 1350 : 1150;
    this.indicatorSide = this.indicatorSide ? 0 : 1;
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.045, ctx.currentTime + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.06);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start();
    osc.stop(ctx.currentTime + 0.08);
    this.indicatorTimer = 0.5;
  }

  horn(duration = 0.55): void {
    if (!this.ctx || !this.master) return;
    const ctx = this.ctx;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + 0.02);
    gain.gain.setTargetAtTime(0.0001, ctx.currentTime + duration, 0.08);
    gain.connect(this.master);
    for (const frequency of [392, 466]) {
      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.value = frequency;
      osc.connect(gain);
      osc.start();
      osc.stop(ctx.currentTime + duration + 0.4);
    }
  }

  crash(strength: number): void {
    if (!this.ctx || !this.master) return;
    const ctx = this.ctx;
    const length = Math.floor(ctx.sampleRate * 0.4);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      const decay = 1 - i / length;
      data[i] = (Math.random() * 2 - 1) * decay * decay;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900 + strength * 1800;
    const gain = ctx.createGain();
    gain.gain.value = Math.min(0.5, 0.1 + strength * 0.5);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start();
  }
}
