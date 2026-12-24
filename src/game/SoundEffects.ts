import { createRandom } from './random';

export type SoundEffectName =
  | 'launch' | 'paddle' | 'wall' | 'glass' | 'stone' | 'metal' | 'boss' | 'bossBreak' | 'bossWarning' | 'bossAttack' | 'bossRage' | 'shield' | 'batHit' | 'powerup' | 'laser' | 'lifeLost' | 'level'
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
  /** Seconds until the note is at its loudest. Short for things that strike each other. */
  attack?: number;
}

/** A burst of hiss, for the scrape and crumble of an impact. */
interface Noise {
  /** Which part of the hiss is heard. */
  filter: BiquadFilterType;
  frequency: number;
  sharpness?: number;
  duration: number;
  delay?: number;
  gain: number;
}

interface Sound {
  notes: Note[];
  noises?: Noise[];
}

const STRIKE = 0.002;
const NOISE_SECONDS = 1;

const melody = (frequencies: number[], step: number, duration: number, shape: OscillatorType, gain: number): Sound => ({
  notes: frequencies.map((frequency, index) => ({ frequency, slideTo: frequency, duration, delay: index * step, shape, gain })),
});

/** Overtones that do not fit together, which is what makes a struck object ring. Higher ones fade sooner. */
const ring = (base: number, ratios: number[], duration: number, gain: number, delay = 0): Note[] =>
  ratios.map((ratio, index) => ({
    frequency: base * ratio, slideTo: base * ratio * 0.995, duration: duration / (1 + index * 0.45), delay, shape: 'sine', gain: gain / (1 + index * 0.6), attack: STRIKE,
  }));

export const SOUNDS: Record<SoundEffectName, Sound> = {
  launch: { notes: [{ frequency: 300, slideTo: 720, duration: 0.14, shape: 'sine', gain: 0.3 }] },
  // A rubbery knock.
  paddle: {
    notes: [{ frequency: 250, slideTo: 150, duration: 0.1, shape: 'sine', gain: 0.34, attack: STRIKE }, { frequency: 510, duration: 0.04, shape: 'triangle', gain: 0.09, attack: STRIKE }],
    noises: [{ filter: 'lowpass', frequency: 1400, duration: 0.025, gain: 0.1 }],
  },
  // A dull tap that stays in the background.
  wall: {
    notes: [{ frequency: 185, slideTo: 120, duration: 0.07, shape: 'triangle', gain: 0.18, attack: STRIKE }],
    noises: [{ filter: 'bandpass', frequency: 900, sharpness: 1.2, duration: 0.03, gain: 0.12 }],
  },
  // A bright crack, then a few splinters.
  glass: {
    notes: [...ring(2350, [1, 1.52, 2.31], 0.16, 0.1), ...ring(3300, [1, 1.37], 0.09, 0.05, 0.055), ...ring(4150, [1], 0.08, 0.045, 0.11)],
    noises: [{ filter: 'highpass', frequency: 4200, duration: 0.09, gain: 0.16 }, { filter: 'highpass', frequency: 6000, duration: 0.12, delay: 0.05, gain: 0.05 }],
  },
  // A thud, then crumbling.
  stone: {
    notes: [{ frequency: 165, slideTo: 62, duration: 0.13, shape: 'sine', gain: 0.4, attack: STRIKE }],
    noises: [{ filter: 'lowpass', frequency: 950, duration: 0.11, gain: 0.5 }, { filter: 'bandpass', frequency: 1700, sharpness: 0.8, duration: 0.16, delay: 0.035, gain: 0.12 }],
  },
  // A clang that rings on.
  metal: {
    notes: ring(560, [1, 1.51, 2.67, 3.94, 5.4], 0.42, 0.14),
    noises: [{ filter: 'bandpass', frequency: 3200, sharpness: 1.5, duration: 0.03, gain: 0.16 }],
  },
  boss: {
    notes: [{ frequency: 150, slideTo: 60, duration: 0.2, shape: 'triangle', gain: 0.34, attack: STRIKE }, ...ring(285, [1, 1.49, 2.58, 3.87], 0.5, 0.15)],
    noises: [{ filter: 'bandpass', frequency: 2200, sharpness: 1, duration: 0.04, gain: 0.18 }],
  },
  bossBreak: {
    notes: [{ frequency: 130, slideTo: 38, duration: 0.7, shape: 'sine', gain: 0.5, attack: STRIKE }, ...ring(210, [1, 1.47, 2.41, 3.66, 5.1], 1, 0.15)],
    noises: [{ filter: 'lowpass', frequency: 1300, duration: 0.55, gain: 0.45 }, { filter: 'bandpass', frequency: 2600, sharpness: 0.7, duration: 0.5, delay: 0.12, gain: 0.12 }],
  },
  // Two low pulses that rise.
  bossWarning: { notes: [{ frequency: 110, slideTo: 165, duration: 0.24, shape: 'sawtooth', gain: 0.13 }, { frequency: 130, slideTo: 220, duration: 0.3, delay: 0.32, shape: 'sawtooth', gain: 0.15 }] },
  bossAttack: { notes: [{ frequency: 420, slideTo: 90, duration: 0.32, shape: 'triangle', gain: 0.2 }] },
  // A growl.
  bossRage: {
    notes: [{ frequency: 95, slideTo: 55, duration: 0.7, shape: 'sawtooth', gain: 0.2 }, { frequency: 143, slideTo: 80, duration: 0.6, shape: 'square', gain: 0.07 }],
    noises: [{ filter: 'lowpass', frequency: 700, duration: 0.6, gain: 0.3 }],
  },
  // A light, high tap: this hit did nothing.
  shield: { notes: ring(1250, [1, 1.5], 0.12, 0.08) },
  batHit: {
    notes: [{ frequency: 240, slideTo: 55, duration: 0.28, shape: 'square', gain: 0.13, attack: STRIKE }],
    noises: [{ filter: 'lowpass', frequency: 1100, duration: 0.18, gain: 0.35 }],
  },
  powerup: melody([523, 659, 988], 0.06, 0.14, 'sine', 0.24),
  // Short and quiet, because it repeats.
  laser: { notes: [{ frequency: 1250, slideTo: 420, duration: 0.09, shape: 'triangle', gain: 0.11, attack: STRIKE }] },
  lifeLost: { notes: [{ frequency: 330, slideTo: 130, duration: 0.34, shape: 'triangle', gain: 0.26 }] },
  level: melody([523, 659, 784, 1047], 0.09, 0.2, 'triangle', 0.22),
  button: { notes: [{ frequency: 420, slideTo: 620, duration: 0.06, shape: 'sine', gain: 0.2 }] },
  toggle: { notes: [{ frequency: 700, slideTo: 900, duration: 0.05, shape: 'triangle', gain: 0.2 }] },
  count: { notes: [{ frequency: 440, slideTo: 440, duration: 0.1, shape: 'triangle', gain: 0.24 }] },
  go: { notes: [{ frequency: 880, slideTo: 880, duration: 0.2, shape: 'triangle', gain: 0.24 }] },
  victory: melody([523, 659, 784, 1047, 784, 1047, 1319], 0.11, 0.26, 'triangle', 0.24),
  gameOver: melody([440, 392, 330, 262], 0.15, 0.28, 'triangle', 0.22),
};

export class SoundEffects {
  private context: AudioContext | null = null;
  private settings: SoundSettings;
  private silenced = false;
  private hiss: AudioBuffer | null = null;

  private readonly random = createRandom(3);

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
    this.hiss = null;
  }

  allow(): void {
    this.silenced = false;
  }

  play(name: SoundEffectName): void {
    if (this.silenced || this.settings.muted || this.settings.volume <= 0) return;
    const context = this.getContext();
    if (!context) return;
    if (context.state === 'suspended') void context.resume();
    const { notes, noises = [] } = SOUNDS[name];
    for (const note of notes) this.playNote(context, note);
    for (const noise of noises) this.playNoise(context, noise);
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
    envelope.gain.exponentialRampToValueAtTime(peak, startAt + (note.attack ?? 0.012));
    envelope.gain.exponentialRampToValueAtTime(0.0001, startAt + note.duration);
    oscillator.connect(envelope);
    envelope.connect(context.destination);
    oscillator.start(startAt);
    oscillator.stop(startAt + note.duration + 0.01);
  }

  private playNoise(context: AudioContext, noise: Noise): void {
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const envelope = context.createGain();
    const startAt = context.currentTime + (noise.delay ?? 0);
    source.buffer = this.getHiss(context);
    filter.type = noise.filter;
    filter.frequency.setValueAtTime(noise.frequency, startAt);
    filter.Q.setValueAtTime(noise.sharpness ?? 0.7, startAt);
    envelope.gain.setValueAtTime(Math.max(0.0001, this.settings.volume * noise.gain), startAt);
    envelope.gain.exponentialRampToValueAtTime(0.0001, startAt + noise.duration);
    source.connect(filter);
    filter.connect(envelope);
    envelope.connect(context.destination);
    // A different part of the hiss each time, so repeated hits do not sound identical.
    source.start(startAt, this.random() * (NOISE_SECONDS - noise.duration), noise.duration);
  }

  private getHiss(context: AudioContext): AudioBuffer {
    if (!this.hiss) {
      const length = Math.round(context.sampleRate * NOISE_SECONDS);
      this.hiss = context.createBuffer(1, length, context.sampleRate);
      const samples = this.hiss.getChannelData(0);
      for (let index = 0; index < length; index += 1) samples[index] = this.random() * 2 - 1;
    }
    return this.hiss;
  }

  private getContext(): AudioContext | null {
    if (typeof window === 'undefined' || !('AudioContext' in window)) return null;
    this.context ??= new AudioContext();
    return this.context;
  }
}
