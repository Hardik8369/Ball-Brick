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
function compare(difficulty: (typeof TRACED_GAMES)[number][0], seed: number, graphics: GraphicsQuality, reducedMotion: boolean) {
  const onSlowMotion = vi.fn();
  const trace = recordTrace(chosen => createHarness(chosen, { getGraphics: () => graphics, prefersReducedMotion: () => reducedMotion }, { onSlowMotion }), difficulty, seed);
  const expected = (before as unknown as Record<string, PhysicsTrace>)[`${difficulty}-${seed}`];
  // The samples come first, because they show where two games part. The hash covers everything.
  expect(trace.samples).toEqual(expected.samples);
  expect(trace).toEqual(expected);
  expect(onSlowMotion).toHaveBeenCalledTimes(reducedMotion ? 0 : 1);
}

describe('physics, compared with recordings of the game before its graphics were redone', () => {
  it('has recordings in which the game goes on after the boss, and one that ends with it', () => {
    const left = Object.values(before).map(game => game.bossDefeats[0][1]);
    expect(left.some(count => count > 0)).toBe(true);
    expect(left).toContain(0);
  });

  it.each(TRACED_GAMES)('is identical in a whole %s campaign (seed %i)', (difficulty, seed) => {
    compare(difficulty, seed, 'medium', false);
  });

  it.each([['low', false], ['high', false], ['medium', true]] as const)('is identical with %s graphics, reduced motion: %s', (graphics, reducedMotion) => {
    compare('expert', 7, graphics, reducedMotion);
  });
});
