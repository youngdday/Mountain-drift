// Procedural Web Audio API sound engine tuned for a deep, warm, organic V8 exhaust (zero buzzy synth fizz)
export class RallyAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;

  // Warm PeriodicWave V8 core + sub-bass + organic exhaust air-roar noise + subtle firing-pulse LFO
  private coreOsc: OscillatorNode | null = null;
  private bankOsc: OscillatorNode | null = null;
  private subOsc: OscillatorNode | null = null;
  private pulseLfo: OscillatorNode | null = null;
  private pulseDepth: GainNode | null = null;

  private exhaustNoiseGain: GainNode | null = null;
  private exhaustNoiseFilter: BiquadFilterNode | null = null;
  private turboNoiseGain: GainNode | null = null;
  private turboNoiseFilter: BiquadFilterNode | null = null;

  private bodyFilter: BiquadFilterNode | null = null;
  private chestBoost: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  private tireGain: GainNode | null = null;
  private tireFilter: BiquadFilterNode | null = null;
  private gravelGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private enabled = true;
  private initialized = false;
  private lastThrottle = 0;
  private lastRpm = 0;
  private popCooldown = 0;
  private lastGear = 1;

  public isEnabled(): boolean {
    return this.enabled;
  }

  public unlock(): void {
    if (!this.initialized) {
      this.init();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public setEnabled(on: boolean): void {
    this.enabled = on;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(on ? 0.48 : 0, this.ctx.currentTime, 0.06);
    }
  }

  public toggle(): boolean {
    this.setEnabled(!this.enabled);
    return this.enabled;
  }

  private createPinkNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const bufSize = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const data = buf.getChannelData(0);
    // Paul Kellet pink-noise approximation for warm organic exhaust rumble & breeze
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < bufSize; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
    }
    return buf;
  }

  private createV8PeriodicWave(ctx: AudioContext): PeriodicWave {
    // Rich warm low-order cylinder pressure harmonics — rolls off smoothly above 6th harmonic so zero synth buzz!
    const real = new Float32Array([0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0]);
    const imag = new Float32Array([0, 1.0, 0.68, 0.34, 0.24, 0.12, 0.07, 0.03, 0.015]);
    return ctx.createPeriodicWave(real, imag, { disableNormalization: false });
  }

  private init(): void {
    try {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.enabled ? 0.48 : 0;
      master.connect(ctx.destination);
      this.masterGain = master;

      const noiseBuf = this.createPinkNoiseBuffer(ctx);
      this.noiseBuffer = noiseBuf;

      // Warm exhaust chest resonance (+6.5dB around 155 Hz gives real physical V8 weight!)
      const chestBoost = ctx.createBiquadFilter();
      chestBoost.type = 'peaking';
      chestBoost.frequency.value = 155;
      chestBoost.Q.value = 1.2;
      chestBoost.gain.value = 6.5;

      // Smooth roll-off lowpass removes all harsh electronic highs
      const bodyFilter = ctx.createBiquadFilter();
      bodyFilter.type = 'lowpass';
      bodyFilter.frequency.value = 210;
      bodyFilter.Q.value = 0.9;

      const engineGain = ctx.createGain();
      engineGain.gain.value = 0.14;

      const v8Wave = this.createV8PeriodicWave(ctx);

      // Bank A + slightly detuned Bank B (classic cross-plane beat) + deep sub fundamental
      const coreOsc = ctx.createOscillator();
      coreOsc.setPeriodicWave(v8Wave);
      coreOsc.frequency.value = 34;

      const bankOsc = ctx.createOscillator();
      bankOsc.setPeriodicWave(v8Wave);
      bankOsc.frequency.value = 34.8;
      const bankGain = ctx.createGain();
      bankGain.gain.value = 0.72;

      const subOsc = ctx.createOscillator();
      subOsc.type = 'sine';
      subOsc.frequency.value = 17;
      const subGain = ctx.createGain();
      subGain.gain.value = 0.85;

      // Discrete rhythmic cylinder-firing pulse LFO for authentic low-RPM V8 chop/burble
      const pulseLfo = ctx.createOscillator();
      pulseLfo.type = 'triangle';
      pulseLfo.frequency.value = 9.5;
      const pulseDepth = ctx.createGain();
      pulseDepth.gain.value = 0.08;
      pulseLfo.connect(pulseDepth);
      pulseDepth.connect(engineGain.gain);

      coreOsc.connect(bodyFilter);
      bankOsc.connect(bankGain);
      bankGain.connect(bodyFilter);
      subOsc.connect(subGain);
      subGain.connect(chestBoost);

      // Organic exhaust pipe breath/roar (pink noise sculpted by throttle & RPM)
      const exhaustSrc = ctx.createBufferSource();
      exhaustSrc.buffer = noiseBuf;
      exhaustSrc.loop = true;
      const exhaustNoiseFilter = ctx.createBiquadFilter();
      exhaustNoiseFilter.type = 'bandpass';
      exhaustNoiseFilter.frequency.value = 190;
      exhaustNoiseFilter.Q.value = 0.85;
      const exhaustNoiseGain = ctx.createGain();
      exhaustNoiseGain.gain.value = 0.05;
      exhaustSrc.connect(exhaustNoiseFilter);
      exhaustNoiseFilter.connect(exhaustNoiseGain);
      exhaustNoiseGain.connect(chestBoost);
      exhaustSrc.start();

      // Subtle filtered air-rush twin-turbo spool (sounds like real pressurized intake air, not a beep!)
      const turboSrc = ctx.createBufferSource();
      turboSrc.buffer = noiseBuf;
      turboSrc.loop = true;
      const turboNoiseFilter = ctx.createBiquadFilter();
      turboNoiseFilter.type = 'bandpass';
      turboNoiseFilter.frequency.value = 1600;
      turboNoiseFilter.Q.value = 4.2;
      const turboNoiseGain = ctx.createGain();
      turboNoiseGain.gain.value = 0;
      turboSrc.connect(turboNoiseFilter);
      turboNoiseFilter.connect(turboNoiseGain);
      turboNoiseGain.connect(master);
      turboSrc.start();

      bodyFilter.connect(chestBoost);
      chestBoost.connect(engineGain);
      engineGain.connect(master);

      coreOsc.start();
      bankOsc.start();
      subOsc.start();
      pulseLfo.start();

      this.coreOsc = coreOsc;
      this.bankOsc = bankOsc;
      this.subOsc = subOsc;
      this.pulseLfo = pulseLfo;
      this.pulseDepth = pulseDepth;
      this.exhaustNoiseFilter = exhaustNoiseFilter;
      this.exhaustNoiseGain = exhaustNoiseGain;
      this.turboNoiseFilter = turboNoiseFilter;
      this.turboNoiseGain = turboNoiseGain;
      this.bodyFilter = bodyFilter;
      this.chestBoost = chestBoost;
      this.engineGain = engineGain;

      // Wet tire drift hiss + subtle rubber scrub
      const tireSrc = ctx.createBufferSource();
      tireSrc.buffer = noiseBuf;
      tireSrc.loop = true;
      const tireFilter = ctx.createBiquadFilter();
      tireFilter.type = 'bandpass';
      tireFilter.frequency.value = 980;
      tireFilter.Q.value = 1.9;
      const tireGain = ctx.createGain();
      tireGain.gain.value = 0;
      tireSrc.connect(tireFilter);
      tireFilter.connect(tireGain);
      tireGain.connect(master);
      tireSrc.start();
      this.tireFilter = tireFilter;
      this.tireGain = tireGain;

      // Gravel / shoulder rumble
      const gravSrc = ctx.createBufferSource();
      gravSrc.buffer = noiseBuf;
      gravSrc.loop = true;
      const gravFilter = ctx.createBiquadFilter();
      gravFilter.type = 'lowpass';
      gravFilter.frequency.value = 210;
      const gravGain = ctx.createGain();
      gravGain.gain.value = 0;
      gravSrc.connect(gravFilter);
      gravFilter.connect(gravGain);
      gravGain.connect(master);
      gravSrc.start();
      this.gravelGain = gravGain;

      this.initialized = true;
    } catch {
      // Ignore if browser blocks audio context
    }
  }

  public update(params: {
    rpmRatio: number; // 0..1
    throttle: number; // 0..1
    gear: number;
    driftIntensity: number; // 0..1
    offTrackIntensity: number; // 0..1
    speedRatio: number; // 0..1
    active: boolean;
    dt: number;
  }): void {
    if (!this.initialized || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const { rpmRatio, throttle, gear, driftIntensity, offTrackIntensity, speedRatio, active, dt } = params;

    if (this.popCooldown > 0) this.popCooldown -= dt;

    // Deep velvety V8 register (never piercing or buzzy)
    const baseFreq = active ? 32 + rpmRatio * 84 : 26;
    this.coreOsc?.frequency.setTargetAtTime(baseFreq, now, 0.045);
    this.bankOsc?.frequency.setTargetAtTime(baseFreq * 1.022, now, 0.045);
    this.subOsc?.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.045);

    // Distinct lumpy V8 burble at idle/low RPM, tightening cleanly as revs climb
    this.pulseLfo?.frequency.setTargetAtTime(active ? 8.5 + rpmRatio * 20 : 7.0, now, 0.06);
    this.pulseDepth?.gain.setTargetAtTime(
      active ? (1 - rpmRatio * 0.72) * (0.065 + throttle * 0.05) : 0.055,
      now,
      0.06,
    );

    // Warm smooth low-pass breathing open on gas
    const cutoff = active ? 170 + throttle * 290 + rpmRatio * 340 : 120;
    this.bodyFilter?.frequency.setTargetAtTime(cutoff, now, 0.055);
    this.chestBoost?.frequency.setTargetAtTime(135 + rpmRatio * 75, now, 0.06);

    const engVol = active ? 0.2 + throttle * 0.14 + rpmRatio * 0.1 : 0.095;
    this.engineGain?.gain.setTargetAtTime(engVol, now, 0.06);

    // Organic exhaust air roar rises with load & revs (makes engine sound genuinely real!)
    this.exhaustNoiseFilter?.frequency.setTargetAtTime(active ? 160 + rpmRatio * 420 : 120, now, 0.06);
    this.exhaustNoiseGain?.gain.setTargetAtTime(
      active ? 0.05 + throttle * 0.18 + rpmRatio * 0.12 : 0.025,
      now,
      0.06,
    );

    // Natural intake turbo air rush only under boost
    const boost = active && throttle > 0.25 ? Math.max(0, (rpmRatio - 0.35) / 0.65) * throttle : 0;
    this.turboNoiseFilter?.frequency.setTargetAtTime(1300 + rpmRatio * 1900, now, 0.07);
    this.turboNoiseGain?.gain.setTargetAtTime(boost * 0.09, now, 0.08);

    // Wet tarmac tire spray hiss
    const tireVol = active ? Math.min(0.28, driftIntensity * 0.26 * (0.35 + speedRatio * 0.65)) : 0;
    this.tireGain?.gain.setTargetAtTime(tireVol, now, 0.045);
    this.tireFilter?.frequency.setTargetAtTime(840 + driftIntensity * 620, now, 0.05);

    // Gravel / shoulder rumble
    const gravVol = active ? Math.min(0.24, offTrackIntensity * 0.22 * speedRatio) : 0;
    this.gravelGain?.gain.setTargetAtTime(gravVol, now, 0.05);

    // Upshift deep thump + soft lift-off crackle
    if (active && gear > this.lastGear && this.lastRpm > 0.65 && this.popCooldown <= 0) {
      this.playUpshiftBark();
      this.popCooldown = 0.35;
    } else if (active && this.lastThrottle > 0.55 && throttle < 0.2 && this.lastRpm > 0.52 && this.popCooldown <= 0) {
      this.playOverrunCrackle();
      this.popCooldown = 0.5;
    }

    if (active && gear < this.lastGear && gear >= 1 && rpmRatio > 0.35 && this.popCooldown <= 0) {
      this.playOverrunCrackle();
      this.popCooldown = 0.3;
    }

    this.lastThrottle = throttle;
    this.lastRpm = rpmRatio;
    this.lastGear = gear;
  }

  public playUpshiftBark(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || !this.enabled) return;
    const now = this.ctx.currentTime;

    // Deep muted exhaust thump
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(320, now);
    lp.frequency.exponentialRampToValueAtTime(95, now + 0.16);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.45, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    src.connect(lp);
    lp.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.18);
  }

  public playOverrunCrackle(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || !this.enabled) return;
    const now = this.ctx.currentTime;
    const count = 3 + Math.floor(Math.random() * 2);
    for (let i = 0; i < count; i++) {
      const t = now + i * (0.055 + Math.random() * 0.05);
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 260 + Math.random() * 340;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.28 + Math.random() * 0.16, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.08 + Math.random() * 0.04);
      src.connect(lp);
      lp.connect(g);
      g.connect(this.masterGain);
      src.start(t);
      src.stop(t + 0.14);
    }
  }

  public playTurboFlutter(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || !this.enabled) return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      const t = now + i * 0.052;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1700 - i * 190;
      filter.Q.value = 4.2;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.exponentialRampToValueAtTime(0.09 * (1 - i * 0.22), t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
      src.connect(filter);
      filter.connect(g);
      g.connect(this.masterGain);
      src.start(t);
      src.stop(t + 0.055);
    }
  }

  public playExhaustPop(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || !this.enabled) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 320;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    src.connect(lp);
    lp.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.12);
  }

  public playGuardrailHit(intensity: number): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || !this.enabled) return;
    const now = this.ctx.currentTime;
    const clamped = Math.min(1, Math.max(0.15, intensity));

    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(140 * clamped + 60, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.18);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(0.34 * clamped, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(og);
    og.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.23);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 920;
    bp.Q.value = 1.6;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.24 * clamped, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    src.connect(bp);
    bp.connect(ng);
    ng.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.2);
  }

  public playCountdownBeep(go: boolean): void {
    if (!this.ctx || !this.masterGain || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = go ? 'triangle' : 'sine';
    osc.frequency.value = go ? 880 : 440;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(go ? 0.18 : 0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (go ? 0.42 : 0.18));
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + (go ? 0.44 : 0.2));
  }

  public dispose(): void {
    try {
      this.ctx?.close();
    } catch {
      // noop
    }
    this.ctx = null;
    this.initialized = false;
  }
}
