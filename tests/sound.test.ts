// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SoundEffects, SOUNDS, type SoundEffectName } from '../src/game/SoundEffects';

const IMPACTS = ['glass', 'stone', 'metal', 'paddle', 'wall'] as const;
let tones: number[];
let noises: { filter: string; frequency: number; samples: Float32Array }[];
let loudest: number;

beforeEach(() => {
  tones = [];
  noises = [];
  loudest = 0;
  const createGain = () => {
    const raise = (value: number) => { loudest = Math.max(loudest, value); };
    return { gain: { setValueAtTime: raise, exponentialRampToValueAtTime: raise }, connect() {} };
  };
  vi.stubGlobal('AudioContext', class {
    state = 'running';
    currentTime = 0;
    sampleRate = 8000;
    destination = {};
    createGain = createGain;
    createOscillator() {
      return { type: '', frequency: { setValueAtTime(value: number) { tones.push(value); }, exponentialRampToValueAtTime() {} }, connect() {}, start() {}, stop() {} };
    }
    createBuffer(_channels: number, length: number) {
      const samples = new Float32Array(length);
      return { getChannelData: () => samples };
    }
    createBiquadFilter() {
      const filter = { type: '', cutoff: 0, frequency: { setValueAtTime(value: number) { filter.cutoff = value; } }, Q: { setValueAtTime() {} }, connect() {} };
      return filter;
    }
    createBufferSource() {
      let filter: { type: string; cutoff: number };
      return {
        buffer: null as { getChannelData(): Float32Array } | null,
        connect(target: typeof filter) { filter = target; },
        start(_when: number, offset: number, duration: number) {
          expect(offset).toBeGreaterThanOrEqual(0);
          expect(offset + duration).toBeLessThanOrEqual(1);
          noises.push({ filter: filter.type, frequency: filter.cutoff, samples: this.buffer!.getChannelData() });
        },
      };
    }
    close() { return Promise.resolve(); }
  });
});

afterEach(() => vi.unstubAllGlobals());

function record(name: SoundEffectName) {
  tones = [];
  noises = [];
  new SoundEffects({ volume: 1, muted: false }).play(name);
  return { tones: [...tones], noises: noises.map(({ filter, frequency }) => [filter, frequency]) };
}

describe('impact sounds', () => {
  it('are different for glass, stone, metal, the paddle and walls', () => {
    const recordings = IMPACTS.map(record);
    expect(recordings.every(recording => recording.tones.length > 0 && recording.noises.length > 0)).toBe(true);
    expect(new Set(recordings.map(recording => JSON.stringify(recording))).size).toBe(IMPACTS.length);
  });

  it('are bright for glass, dull for stone, and ring longest for metal', () => {
    expect(Math.min(...record('glass').tones)).toBeGreaterThan(2000);
    expect(Math.max(...record('stone').tones)).toBeLessThan(200);
    const length = (name: SoundEffectName) => Math.max(...SOUNDS[name].notes.map(note => (note.delay ?? 0) + note.duration));
    for (const other of IMPACTS.filter(name => name !== 'metal')) expect(length('metal')).toBeGreaterThan(length(other) * 2);
  });

  it('are made with real noise', () => {
    record('stone');
    const { samples } = noises[0];
    expect(Math.max(...samples)).toBeGreaterThan(0.9);
    expect(Math.min(...samples)).toBeLessThan(-0.9);
  });

  it.each([{ volume: 1, muted: true }, { volume: 0, muted: false }])('stay silent with %o', settings => {
    const sound = new SoundEffects(settings);
    IMPACTS.forEach(name => sound.play(name));
    expect([tones, noises]).toEqual([[], []]);
  });

  it('follow the volume', () => {
    new SoundEffects({ volume: 1, muted: false }).play('metal');
    const full = loudest;
    loudest = 0;
    new SoundEffects({ volume: 0.5, muted: false }).play('metal');
    expect(loudest).toBeCloseTo(full / 2);
  });
});
