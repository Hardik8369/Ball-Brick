export type SoundEffectName = 'launch' | 'paddle' | 'brick' | 'powerup' | 'lifeLost' | 'level';

export interface SoundSettings {
  volume: number;
  muted: boolean;
}

const tones: Record<SoundEffectName, { frequency: number; duration: number; shape: OscillatorType; gain: number }> = {
  launch: { frequency: 380, duration: 0.11, shape: 'sine', gain: 0.3 },
  paddle: { frequency: 260, duration: 0.07, shape: 'sine', gain: 0.22 },
  brick: { frequency: 520, duration: 0.075, shape: 'triangle', gain: 0.2 },
  powerup: { frequency: 660, duration: 0.2, shape: 'sine', gain: 0.3 },
  lifeLost: { frequency: 185, duration: 0.22, shape: 'sine', gain: 0.24 },
  level: { frequency: 740, duration: 0.3, shape: 'sine', gain: 0.26 },
};

export class SoundEffects {
  private context: AudioContext | null = null;
  private settings: SoundSettings;

  constructor(settings: SoundSettings) {
    this.settings = settings;
  }

  configure(settings: SoundSettings): void {
    this.settings = settings;
  }

  async unlock(): Promise<void> {
    const context = this.getContext();
    if (context?.state === 'suspended') await context.resume();
  }

  play(name: SoundEffectName): void {
    if (this.settings.muted || this.settings.volume <= 0) return;
    const context = this.getContext();
    if (!context) return;
    if (context.state === 'suspended') void context.resume();

    const tone = tones[name];
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    const startAt = context.currentTime;
    const peak = Math.max(0.0001, this.settings.volume * tone.gain);
    oscillator.type = tone.shape;
    oscillator.frequency.setValueAtTime(tone.frequency, startAt);
    oscillator.frequency.exponentialRampToValueAtTime(tone.frequency * 0.72, startAt + tone.duration);
    envelope.gain.setValueAtTime(0.0001, startAt);
    envelope.gain.exponentialRampToValueAtTime(peak, startAt + 0.012);
    envelope.gain.exponentialRampToValueAtTime(0.0001, startAt + tone.duration);
    oscillator.connect(envelope);
    envelope.connect(context.destination);
    oscillator.start(startAt);
    oscillator.stop(startAt + tone.duration + 0.01);
  }

  private getContext(): AudioContext | null {
    if (typeof window === 'undefined' || !('AudioContext' in window)) return null;
    this.context ??= new AudioContext();
    return this.context;
  }
}
