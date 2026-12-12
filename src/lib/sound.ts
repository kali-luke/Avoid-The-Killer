class SoundEngine {
  private ctx: AudioContext | null = null;
  public muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    volume = 0.14,
    delay = 0,
    endFreq?: number
  ) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  wheelTick(pitchBoost = 0) {
    this.tone(520 + pitchBoost * 180, 0.045, 'triangle', 0.1, 0, 260);
  }

  killerChosen() {
    this.tone(110, 0.55, 'sawtooth', 0.16, 0, 55);
    this.tone(220, 0.45, 'square', 0.08, 0.04, 108);
    this.tone(466.16, 0.35, 'triangle', 0.12, 0.06, 440);
  }

  promptAppear() {
    this.tone(330, 0.18, 'sine', 0.1, 0, 660);
    this.tone(660, 0.25, 'triangle', 0.1, 0.12);
  }

  lockIn() {
    this.tone(523.25, 0.08, 'sine', 0.12, 0);
    this.tone(783.99, 0.14, 'sine', 0.12, 0.07);
  }

  countdownTick(urgent = false) {
    this.tone(urgent ? 880 : 440, 0.07, 'square', urgent ? 0.09 : 0.05);
  }

  revealSting() {
    this.tone(92.5, 0.7, 'sawtooth', 0.18, 0, 48);
    this.tone(185, 0.5, 'sawtooth', 0.1, 0.05, 174.6);
    this.tone(622.25, 0.4, 'triangle', 0.11, 0.08, 587.33);
  }

  eliminated() {
    this.tone(160, 0.35, 'sawtooth', 0.16, 0, 52);
    this.tone(110, 0.45, 'square', 0.12, 0.1, 40);
  }

  survived() {
    this.tone(440, 0.12, 'triangle', 0.1, 0);
    this.tone(554.37, 0.12, 'triangle', 0.1, 0.09);
    this.tone(659.25, 0.24, 'triangle', 0.12, 0.18);
  }

  victory() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.tone(n, idx === 3 ? 0.6 : 0.16, 'triangle', 0.14, idx * 0.13);
    });
  }
}

export const sound = new SoundEngine();
