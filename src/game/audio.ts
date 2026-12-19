class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(m: boolean): void {
    this.muted = m;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    try {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    durationSec: number,
    type: OscillatorType,
    volume: number,
    delaySec = 0
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + durationSec);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  public tap(): void {
    this.playTone(520, 420, 0.055, 'triangle', 0.045);
  }

  public step(): void {
    this.playTone(170, 110, 0.045, 'sine', 0.025);
  }

  public gather(critical = false): void {
    if (critical) {
      this.playTone(587.33, 880, 0.14, 'triangle', 0.08, 0);
      this.playTone(880, 1174.66, 0.22, 'sine', 0.07, 0.08);
    } else {
      this.playTone(440, 659.25, 0.12, 'triangle', 0.07, 0);
      this.playTone(659.25, 880, 0.16, 'sine', 0.055, 0.06);
    }
  }

  public signalPulse(): void {
    this.playTone(329.63, 523.25, 0.18, 'sine', 0.06, 0);
    this.playTone(523.25, 783.99, 0.22, 'sine', 0.045, 0.1);
  }

  public levelUp(): void {
    this.playTone(392.0, 392.0, 0.13, 'triangle', 0.07, 0);
    this.playTone(493.88, 493.88, 0.13, 'triangle', 0.07, 0.09);
    this.playTone(587.33, 587.33, 0.15, 'triangle', 0.075, 0.18);
    this.playTone(783.99, 783.99, 0.32, 'sine', 0.085, 0.27);
  }

  public lever(): void {
    this.playTone(220, 330, 0.12, 'square', 0.04, 0);
    this.playTone(330, 494, 0.2, 'triangle', 0.065, 0.09);
  }

  public hit(): void {
    this.playTone(180, 75, 0.18, 'sawtooth', 0.065);
  }

  public blink(): void {
    this.playTone(720, 260, 0.16, 'sine', 0.065, 0);
    this.playTone(320, 960, 0.14, 'triangle', 0.05, 0.06);
  }
}

export const soundEngine = new SoundEngine();
