// @vitest-environment jsdom
import type * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DIFFICULTY_SETTINGS } from '../src/game/rules';
import { createHarness, FRAME_MS, type Harness } from './sceneHarness';

vi.mock('three', async importOriginal => ({
  ...await importOriginal<typeof import('three')>(),
  WebGLRenderer: (await import('./fakeRenderer')).FakeRenderer,
}));

const CHANGES = [[1, 2], [2, 3], [3, 4], [4, 5]] as const;
const TIMED = ['wide', 'slow', 'fire', 'laser'] as const;
const originalSize = [window.innerWidth, window.innerHeight];
let game: Harness;
/** The clock of the page, which also times the presses. */
let clock: number;

beforeEach(() => {
  Object.assign(window, { innerWidth: 1920, innerHeight: 1080 });
  clock = 50_000;
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
});
afterEach(() => {
  game.scene.dispose();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  [window.innerWidth, window.innerHeight] = originalSize;
});

const frames = (count: number) => { for (let index = 0; index < count; index += 1) { clock += FRAME_MS; game.frame(); } };
/** Time that passes for the page and the game, with or without the game running. */
const wait = (milliseconds: number) => { clock += milliseconds; game.skip(milliseconds); };
const press = (key: string, repeat = false) => window.dispatchEvent(new KeyboardEvent('keydown', { key, repeat, bubbles: true }));
const release = (key: string) => window.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true }));
const click = () => window.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
const point = (share: number) => window.dispatchEvent(new MouseEvent('pointermove', { clientX: window.innerWidth * share }));
const symbolsShown = () => (game.scene as unknown as { scene: THREE.Scene }).scene.children.filter(({ name }) => name.startsWith('power-')).length;

/** Leaves one brick right above the ball, or above the gun, and lets it break. */
function clearLevel(by: 'ball' | 'bullet' = 'ball') {
  const { state } = game;
  vi.spyOn(Math, 'random').mockReturnValue(0.9);
  const last = state.bricks.find(brick => !brick.userData.isBoss)!;
  state.bricks.filter(brick => brick !== last).forEach(brick => { brick.position.y = 50; });
  state.bricks = [last];
  last.userData.health = 1;
  const { level } = state;
  if (by === 'ball') {
    Object.assign(last.position, { x: 0, y: 1 });
    game.fly(0, 0.5, 0, 0.1);
  } else {
    Object.assign(last.position, { x: state.paddle.position.x - 0.75, y: -1 });
    game.fly(3, 2, 0, 0.0001);
    state.activatePowerUp('laser', game.now());
  }
  for (let index = 0; index < 90 && state.level === level; index += 1) frames(1);
  expect(state.level).toBe(level + 1);
}

/** Plays up to the end of a level, and through the page's celebration, which pauses the game as in the real page. */
function finishLevel(from: number, prepare: () => void = () => undefined, by: 'ball' | 'bullet' = 'ball') {
  const onLevelChange = vi.fn((level: number) => { if (level > 1) game.scene.pause(); });
  game = createHarness('standard', {}, { onLevelChange });
  if (from > 1) game.loadLevel(from);
  game.fly(0, 0.5, 0, 0.0001);
  prepare();
  clearLevel(by);
  wait(1_700);
  game.scene.resume();
}

function expectWaiting() {
  const { state, callbacks } = game;
  expect(state.ballInFlight).toBe(false);
  expect(state.balls).toHaveLength(1);
  expect(state.ball.position.x).toBeCloseTo(state.paddle.position.x, 10);
  expect(state.ball.position.y).toBeCloseTo(state.paddle.position.y + 0.45, 10);
  expect(callbacks.onBallReady).toHaveBeenLastCalledWith(true);
}

describe.each(CHANGES)('from level %i to level %i', (from, to) => {
  it('one ball rests on the bat and follows it, without any time limit', () => {
    finishLevel(from);
    const { state } = game;
    const { score, lives } = state;
    const bricks = state.bricks.length;
    for (const share of [0.4, 0.62, 0.5]) {
      point(share);
      frames(60);
      expect(state.paddle.position.x).toBeCloseTo((share * 2 - 1) * state.viewHeight * 16 / 9 / 2, 3);
      expectWaiting();
    }
    for (let minute = 0; minute < 30; minute += 1) { wait(60_000); frames(20); }
    expectWaiting();
    expect([state.level, state.score, state.lives, state.bricks.length]).toEqual([to, score, lives, bricks]);
  });

  it.each([['a click', click], ['a key', () => press(' ')], ['an arrow key', () => press('ArrowLeft')]])('launches with %s, at the launch speed of the level', (_name, launch) => {
    finishLevel(from);
    wait(600);
    frames(1);
    expectWaiting();
    launch();
    expect(game.state.ballInFlight).toBe(true);
    expect(game.callbacks.onBallReady).toHaveBeenLastCalledWith(false);
    const { speed, speedPerLevel } = DIFFICULTY_SETTINGS.standard;
    expect(game.speed()).toBeCloseTo(Math.min(0.18, speed + (to - 1) * speedPerLevel), 10);
    const { y } = game.state.ball.position;
    frames(5);
    expect(game.state.ball.position.y).toBeGreaterThan(y);
  });

  it('is not launched by clicks and keys left over from the last level', () => {
    finishLevel(from);
    // The press that closed the celebration, and a hasty second one.
    click();
    press('Enter');
    wait(300);
    click();
    press(' ');
    frames(1);
    expectWaiting();
    // A key held down since the last level keeps repeating, long after. It may move the bat.
    const { x } = game.state.paddle.position;
    for (let index = 0; index < 60; index += 1) { frames(1); press('ArrowRight', true); }
    expectWaiting();
    expect(game.state.paddle.position.x).toBeGreaterThan(x + 0.5);
    release('ArrowRight');
    press(' ', true);
    expectWaiting();
    press(' ');
    expect(game.state.ballInFlight).toBe(true);
  });

  it.each(['ball', 'bullet'] as const)('extra balls, bullets and falling symbols are gone when a %s ends the level', by => {
    finishLevel(from, () => {
      const { state } = game;
      state.activatePowerUp('laser', game.now());
      state.activatePowerUp('multi', game.now());
      frames(20);
      expect(state.laser.bullets.length).toBeGreaterThan(0);
      state.dropPowerUp(3, 3, 'life');
      state.dropPowerUp(-3, 3, 'multi');
      expect(state.balls.length).toBeGreaterThan(1);
    }, by);
    const { state } = game;
    for (let index = 0; index < 100; index += 1) {
      expectWaiting();
      expect(state.laser.bullets).toHaveLength(0);
      expect(state.powerUps).toHaveLength(0);
      expect(symbolsShown()).toBe(0);
      frames(1);
    }
    wait(600);
    click();
    expect(state.balls).toHaveLength(1);
  });

  it('power timers carry over, but stand still until the launch', () => {
    finishLevel(from, () => {
      for (const kind of TIMED) game.state.activatePowerUp(kind, game.now());
      wait(3_000);
      frames(1);
    });
    const { state } = game;
    wait(120_000);
    frames(120);
    for (const kind of TIMED) expect(state.endsAt[kind], kind).toBeGreaterThan(0);
    expect(state.paddle.scale.x).toBe(1.5);
    expect(state.laser.guns.visible).toBe(true);
    click();
    const launched = game.now();
    state.bricks.forEach(brick => { brick.position.y = 50; });
    const ended: Record<string, number> = {};
    while (TIMED.some(kind => state.endsAt[kind])) {
      game.fly(0, 0, 0, 0.0001);
      frames(1);
      for (const kind of TIMED) if (!state.endsAt[kind]) ended[kind] ??= game.now() - launched;
    }
    // 10, 8, 6 and 8 seconds, of which a little over 3 had passed.
    for (const [kind, left] of [['wide', 7_000], ['slow', 5_000], ['fire', 3_000], ['laser', 5_000]] as const) {
      expect(ended[kind], kind).toBeGreaterThan(left - 250);
      expect(ended[kind], kind).toBeLessThanOrEqual(left + 2 * FRAME_MS);
    }
  });

  it('score and lives carry over', () => {
    finishLevel(from, () => { game.state.score = 4_200; game.state.lives = 2; });
    // The last brick and the bonus for the level, as before.
    expect(game.state.score).toBe(4_200 + 100 + 500);
    expect(game.state.lives).toBe(2);
  });

  it('can be paused while it waits, and the ball is still on the bat after Resume', () => {
    finishLevel(from, () => { game.state.activatePowerUp('wide', game.now()); });
    frames(10);
    for (let round = 0; round < 2; round += 1) {
      game.scene.pause();
      click();
      press(' ');
      wait(45_000);
      frames(20);
      expectWaiting();
      game.scene.resume();
      frames(20);
      expectWaiting();
      expect(game.state.endsAt.wide).toBeGreaterThan(0);
    }
    wait(600);
    click();
    expect(game.state.ballInFlight).toBe(true);
    game.state.bricks.forEach(brick => { brick.position.y = 50; });
    game.fly(0, 0, 0, 0.0001);
    frames(1);
    wait(9_000);
    frames(1);
    expect(game.state.endsAt.wide).toBeGreaterThan(0);
    wait(1_000);
    frames(1);
    expect(game.state.endsAt.wide).toBe(0);
  });
});

it('the boss neither moves nor attacks before the launch, but shows its shield', () => {
  finishLevel(4);
  const fight = game.state.bossFight!;
  const { x, y } = fight.mesh.position;
  for (let index = 0; index < 1_000; index += 1) {
    frames(1);
    expect([fight.mesh.position.x, fight.mesh.position.y]).toEqual([x, y]);
    expect(fight.attacks).toHaveLength(0);
  }
  expect((fight.mesh as unknown as THREE.Object3D).getObjectByName('shield')!.visible).toBe(true);
  expect(game.callbacks.onSound).not.toHaveBeenCalledWith('bossWarning');
  click();
  for (let index = 0; index < 100; index += 1) { game.fly(3, -3, 0, 0.0001); frames(1); }
  expect(fight.mesh.position.x).not.toBe(x);
  expect(fight.attacks).toHaveLength(1);
});

it('a restart while a level waits begins level 1 as always', () => {
  finishLevel(2, () => { game.state.activatePowerUp('wide', game.now()); });
  frames(5);
  game.scene.start('standard');
  frames(5);
  expect(game.state.level).toBe(1);
  expect(game.state.endsAt.wide).toBe(0);
  expectWaiting();
  press(' ');
  expect(game.state.ballInFlight).toBe(true);
});
