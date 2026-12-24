export type SoundEffectName =
  | 'launch' | 'paddle' | 'brick' | 'boss' | 'powerup' | 'lifeLost' | 'level'
  | 'button' | 'toggle' | 'count' | 'go' | 'victory' | 'gameOver';

export interface SoundSettings {
  volume: number;
  muted: boolean;
}

interface Note {
  frequency: number;
  /** The pitch it slides to. Defaults to a slight drop, like something plastic being struck. */
  slideTo?: number;
  duration: number;
  delay?: number;
  shape: OscillatorType;
  gain: number;
}

const melody = (frequencies: number[], step: number, duration: number, shape: OscillatorType, gain: number): Note[] =>
  frequencies.map((frequency, index) => ({ frequency, slideTo: frequency, duration, delay: index * step, shape, gain }));

const SOUNDS: Record<SoundEffectName, Note[]> = {
  launch: [{ frequency: 300, slideTo: 720, duration: 0.14, shape: 'sine', gain: 0.3 }],
  paddle: [{ frequency: 260, duration: 0.07, shape: 'sine', gain: 0.24 }, { frequency: 520, duration: 0.04, shape: 'triangle', gain: 0.08 }],
  brick: [{ frequency: 560, duration: 0.075, shape: 'triangle', gain: 0.2 }, { frequency: 1120, duration: 0.05, delay: 0.015, shape: 'sine', gain: 0.1 }],
  boss: [{ frequency: 170, slideTo: 80, duration: 0.2, shape: 'square', gain: 0.11 }, { frequency: 420, duration: 0.09, shape: 'triangle', gain: 0.16 }],
  powerup: melody([523, 659, 988], 0.06, 0.14, 'sine', 0.24),
  lifeLost: [{ frequency: 330, slideTo: 130, duration: 0.34, shape: 'triangle', gain: 0.26 }],
  level: melody([523, 659, 784, 1047], 0.09, 0.2, 'triangle', 0.22),
  button: [{ frequency: 420, slideTo: 620, duration: 0.06, shape: 'sine', gain: 0.2 }],
  toggle: [{ frequency: 700, slideTo: 900, duration: 0.05, shape: 'triangle', gain: 0.2 }],
  count: [{ frequency: 440, slideTo: 440, duration: 0.1, shape: 'triangle', gain: 0.24 }],
  go: [{ frequency: 880, slideTo: 880, duration: 0.2, shape: 'triangle', gain: 0.24 }],
  victory: melody([523, 659, 784, 1047, 784, 1047, 1319], 0.11, 0.26, 'triangle', 0.24),
  gameOver: melody([440, 392, 330, 262], 0.15, 0.28, 'triangle', 0.22),
};

export class SoundEffects {
  private context: AudioContext | null = null;
  private settings: SoundSettings;
  private silenced = false;

  constructor(settings: SoundSettings) {
    this.settings = settings;
  }

  configure(settings: SoundSettings): void {
    this.settings = settings;
  }

  async unlock(): Promise<void> {
    if (this.silenced) return;
    const context = this.getContext();
    if (context?.state === 'suspended') await context.resume();
  }

  /** Cuts off everything that is playing, and stays quiet until `allow` is called. */
  silence(): void {
    this.silenced = true;
    // Notes are scheduled ahead, so closing the context is what stops a melody halfway.
    void this.context?.close();
    this.context = null;
  }

  allow(): void {
    this.silenced = false;
  }

  play(name: SoundEffectName): void {
    if (this.silenced || this.settings.muted || this.settings.volume <= 0) return;
    const context = this.getContext();
    if (!context) return;
    if (context.state === 'suspended') void context.resume();
    for (const note of SOUNDS[name]) this.playNote(context, note);
  }

  private playNote(context: AudioContext, note: Note): void {
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    const startAt = context.currentTime + (note.delay ?? 0);
    const peak = Math.max(0.0001, this.settings.volume * note.gain);
    oscillator.type = note.shape;
    oscillator.frequency.setValueAtTime(note.frequency, startAt);
    oscillator.frequency.exponentialRampToValueAtTime(note.slideTo ?? note.frequency * 0.72, startAt + note.duration);
    envelope.gain.setValueAtTime(0.0001, startAt);
    envelope.gain.exponentialRampToValueAtTime(peak, startAt + 0.012);
    envelope.gain.exponentialRampToValueAtTime(0.0001, startAt + note.duration);
    oscillator.connect(envelope);
    envelope.connect(context.destination);
    oscillator.start(startAt);
    oscillator.stop(startAt + note.duration + 0.01);
  }

  private getContext(): AudioContext | null {
    if (typeof window === 'undefined' || !('AudioContext' in window)) return null;
    this.context ??= new AudioContext();
    return this.context;
  }
}
