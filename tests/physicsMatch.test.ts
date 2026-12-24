// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GraphicsQuality } from '../src/game/graphics';
import before from './physics.fixture.json';
import { recordTrace, TRACED_GAMES, type PhysicsTrace } from './physicsTrace';
import { createHarness } from './sceneHarness';

vi.mock('three', async importOriginal => ({
  ...await importOriginal<typeof import('three')>(),
  WebGLRenderer: (await import('./fakeRenderer')).FakeRenderer,
}));

const originalSize = [window.innerWidth, window.innerHeight];
beforeEach(() => { Object.assign(window, { innerWidth: 1920, innerHeight: 1080 }); });
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  [window.innerWidth, window.innerHeight] = originalSize;
});

/** Plays a recorded game again. Every number in every step has to be the same, down to the last bit. */
function compare(difficulty: (typeof TRACED_GAMES)[number][0], seed: number, level: number, graphics: GraphicsQuality, reducedMotion: boolean) {
  const trace = recordTrace(chosen => createHarness(chosen, { getGraphics: () => graphics, prefersReducedMotion: () => reducedMotion }), difficulty, seed, level);
  const expected = (before as unknown as Record<string, PhysicsTrace>)[`${difficulty}-${seed}-level-${level}`];
  // The samples come first, because they show where two games part. The hash covers everything.
  expect(trace.samples).toEqual(expected.samples);
  expect(trace).toEqual(expected);
}

describe('the ball in levels 1 to 4, compared with recordings of the old game', () => {
  it.each(TRACED_GAMES.flatMap(([difficulty, seed]) => [1, 2, 3, 4].map(level => [difficulty, seed, level] as const)))('is identical on %s (seed %i) in level %i', (difficulty, seed, level) => {
    compare(difficulty, seed, level, 'medium', false);
  });

  it.each([['low', false], ['high', false], ['medium', true]] as const)('is identical with %s graphics, reduced motion: %s', (graphics, reducedMotion) => {
    for (const level of [1, 2, 3, 4]) compare('expert', 7, level, graphics, reducedMotion);
  });
});

it('takes the same steps through the boss fight with and without slow motion', () => {
  const play = (reducedMotion: boolean) => {
    const onSlowMotion = vi.fn();
    const trace = recordTrace(chosen => createHarness(chosen, { prefersReducedMotion: () => reducedMotion }, { onSlowMotion }), 'standard', 4, 5);
    return { trace, slowed: onSlowMotion.mock.calls.length };
  };
  const [normal, reduced] = [play(false), play(true)];
  expect(normal.slowed).toBe(1);
  expect(reduced.slowed).toBe(0);
  expect(normal.trace).toEqual(reduced.trace);
});
