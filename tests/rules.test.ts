// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { isPossibleScore, MAX_SCORE } from '../src/game/rules';
import { autoplay, createHarness, seedRandom } from './sceneHarness';

vi.mock('three', async importOriginal => ({
  ...await importOriginal<typeof import('three')>(),
  WebGLRenderer: class {
    domElement = document.createElement('canvas');
    setPixelRatio() {}
    setSize() {}
    setClearColor() {}
    render() {}
    dispose() {}
  },
}));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each(['casual', 'standard', 'expert'] as const)('accepts every score earned in a full %s campaign', difficulty => {
  seedRandom(11);
  const game = createHarness(difficulty);
  const start = game.now();
  const rejected: number[] = [];
  game.callbacks.onScoreChange.mockImplementation(score => {
    if (!isPossibleScore(score, game.now() - start)) rejected.push(score);
  });
  autoplay(game, 250_000, () => undefined);
  game.scene.dispose();
  expect(game.callbacks.onGameOver).toHaveBeenCalledWith('won');
  expect(rejected).toEqual([]);
});

it('limits scores by total and by time played', () => {
  const hour = 3_600_000;
  expect(isPossibleScore(MAX_SCORE, hour)).toBe(true);
  expect(isPossibleScore(MAX_SCORE + 50, hour)).toBe(false);
  expect(isPossibleScore(20_000, 1_000)).toBe(false);
  expect(isPossibleScore(20_000, 60_000)).toBe(true);
});
