// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { autoplay, createHarness, seedRandom, type Harness } from './sceneHarness';

vi.mock('three', async importOriginal => ({
  ...await importOriginal<typeof import('three')>(),
  WebGLRenderer: (await import('./fakeRenderer')).FakeRenderer,
}));

const MAX_SPEED = 0.18 + 1e-9;
let game: Harness;

afterEach(() => {
  game.scene.dispose();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('brick bounces', () => {
  /** Two bricks far apart, so that breaking one does not clear the level. */
  function isolatedBrick() {
    game = createHarness('standard');
    vi.spyOn(Math, 'random').mockReturnValue(0.9);
    const [brick, spare] = game.state.bricks;
    game.state.bricks = [brick, spare];
    brick.position.x = 0;
    brick.position.y = 0;
    spare.position.x = 5;
    spare.position.y = 5;
    return brick;
  }

  it.each([
    ['left', -1],
    ['right', 1],
  ])('reverses only the horizontal direction when hit from the %s', (_name, side) => {
    isolatedBrick();
    game.fly(side * 0.6, 0, -side * 0.1, 0.02);
    game.frame();
    expect(game.state.bricks).toHaveLength(1);
    expect(game.state.velocityX).toBeCloseTo(side * 0.1);
    expect(game.state.velocityY).toBeCloseTo(0.02);
  });

  it.each([
    ['top', 1],
    ['bottom', -1],
  ])('reverses only the vertical direction when hit from the %s', (_name, side) => {
    isolatedBrick();
    game.fly(0, side * 0.42, 0.02, -side * 0.1);
    game.frame();
    expect(game.state.bricks).toHaveLength(1);
    expect(game.state.velocityX).toBeCloseTo(0.02);
    expect(game.state.velocityY).toBeCloseTo(side * 0.1);
  });
});

describe('boss', () => {
  function bossOnly() {
    game = createHarness('standard');
    game.loadLevel(5);
    const boss = game.state.bricks.find(brick => brick.userData.isBoss)!;
    game.state.bricks = [boss];
    // Each stage begins behind a shield, which has tests of its own.
    game.state.bossFight!.shieldUp = false;
    game.callbacks.onBossHealthChange.mockClear();
    return boss;
  }
  const healthChanges = () => game.callbacks.onBossHealthChange.mock.calls.map(([current]) => current);

  it.each([
    ['side', -1.5, 0, 0.16, 0.03],
    ['bottom', 0, -0.6, 0.03, 0.16],
  ])('loses exactly 1 health when touched from the %s', (_name, x, y, velocityX, velocityY) => {
    const boss = bossOnly();
    game.fly(boss.position.x + x, boss.position.y + y, velocityX, velocityY);
    for (let index = 0; index < 12; index += 1) game.frame();
    expect(healthChanges()).toEqual([11]);
  });

  it('is not drained by a ball rattling between it and the ceiling', () => {
    const boss = bossOnly();
    game.fly(boss.position.x, boss.position.y + 0.5, 0, -0.16);
    for (let index = 0; index < 12; index += 1) game.frame();
    expect(healthChanges()).toEqual([11]);
  });
});

describe('wide paddle', () => {
  it.each([
    ['casual', 1.12],
    ['standard', 1],
    ['expert', 0.9],
  ] as const)('returns to the %s size when it expires', (difficulty, size) => {
    game = createHarness(difficulty);
    expect(game.state.paddle.scale.x).toBe(size);
    game.state.activatePowerUp('wide', game.now());
    expect(game.state.paddle.scale.x).toBe(1.5);
    game.skip(10_000);
    game.frame();
    expect(game.state.paddle.scale.x).toBe(size);
  });
});

describe('ball speed limit of 0.18', () => {
  it.each(['casual', 'standard', 'expert'] as const)('holds for launches on every %s level', difficulty => {
    game = createHarness(difficulty);
    for (let level = 1; level <= 5; level += 1) {
      game.loadLevel(level);
      game.state.prepareServe();
      game.state.launchBall();
      expect(game.speed(), `level ${level}`).toBeGreaterThan(0);
      expect(game.speed(), `level ${level}`).toBeLessThanOrEqual(MAX_SPEED);
    }
  });

  it('holds after paddle hits during a slow-ball power-up', () => {
    game = createHarness('standard');
    game.fly(0, 0, 0, -0.17);
    game.state.activatePowerUp('slow', game.now());
    for (let index = 0; index < 20; index += 1) {
      game.fly(game.state.paddle.position.x, game.state.paddle.position.y + 0.45, 0, -game.speed());
      game.frame();
      expect(game.state.velocityY).toBeGreaterThan(0);
    }
    expect(game.speed()).toBeLessThan(0.14);
    game.fly(0, 0, 0, game.speed());
    game.skip(8_000);
    game.frame();
    expect(game.speed()).toBeGreaterThan(0.17);
    expect(game.speed()).toBeLessThanOrEqual(MAX_SPEED);
  });

  it('holds throughout a simulated expert game', () => {
    seedRandom(7);
    game = createHarness('expert');
    let fastest = 0;
    autoplay(game, 30_000, () => { fastest = Math.max(fastest, ...game.speeds()); });
    expect(fastest).toBeGreaterThan(0.1);
    expect(fastest).toBeLessThanOrEqual(MAX_SPEED);
  });
});
