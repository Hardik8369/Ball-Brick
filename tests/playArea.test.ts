// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Difficulty } from '../src/game/ArcadeScene';
import { autoplay, createHarness, seedRandom, type Harness } from './sceneHarness';

vi.mock('three', async importOriginal => ({
  ...await importOriginal<typeof import('three')>(),
  WebGLRenderer: (await import('./fakeRenderer')).FakeRenderer,
}));

const DESKTOP = [1920, 1080] as const;
const PHONE = [390, 844] as const;
const BALL_RADIUS = 0.19;
const originalSize = [window.innerWidth, window.innerHeight] as const;
let game: Harness;

function setScreen([width, height]: readonly [number, number]) {
  Object.assign(window, { innerWidth: width, innerHeight: height });
  window.dispatchEvent(new Event('resize'));
}

function startOn(screen: readonly [number, number], difficulty: Difficulty = 'standard') {
  setScreen(screen);
  game = createHarness(difficulty);
}

const frames = (count: number) => { for (let index = 0; index < count; index += 1) game.frame(); };
const screenEdge = () => game.state.viewHeight * (window.innerWidth / window.innerHeight) / 2;
const visibleWalls = () => (game.state.sideWalls.visible ? game.state.sideWalls.children.filter(wall => wall.visible) : []);
/** The inner face of the right wall, taken from the mesh the player sees. */
function wallFace() {
  const [left, right] = visibleWalls();
  const face = right.position.x - right.geometry.parameters.width / 2;
  expect(left.position.x + left.geometry.parameters.width / 2).toBeCloseTo(-face);
  return face;
}
const playEdge = () => (visibleWalls().length ? wallFace() : screenEdge());
const ballReach = () => Math.abs(game.state.ball.position.x) + BALL_RADIUS;
const paddleReach = () => Math.abs(game.state.paddle.position.x) + 0.95 * game.state.paddle.scale.x;

beforeEach(() => seedRandom(5));

afterEach(() => {
  game.scene.dispose();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  setScreen(originalSize);
});

describe('side walls', () => {
  it('stand inside a wide screen during a game, and go away with it', () => {
    startOn(DESKTOP);
    expect(visibleWalls()).toHaveLength(2);
    expect(wallFace()).toBeLessThan(screenEdge() / 2);
    game.scene.hide();
    setScreen([1600, 900]);
    expect(visibleWalls()).toHaveLength(0);
  });

  it('are absent on a phone, where the ball still uses the full screen width', () => {
    startOn(PHONE);
    expect(visibleWalls()).toHaveLength(0);
    game.fly(screenEdge() - 0.25, 0, 0.1, 0.1);
    game.state.bricks.forEach(brick => { brick.position.y = 5; });
    game.frame();
    expect(ballReach()).toBeCloseTo(screenEdge());
    expect(game.state.velocityX).toBeCloseTo(-0.1);
  });

  it.each(['casual', 'standard', 'expert'] as const)('hold the ball and paddle throughout a %s campaign', difficulty => {
    startOn(DESKTOP, difficulty);
    const edge = wallFace();
    let furthestBall = 0;
    let furthestPaddle = 0;
    autoplay(game, 60_000, () => {
      furthestBall = Math.max(furthestBall, ballReach());
      furthestPaddle = Math.max(furthestPaddle, paddleReach());
    });
    expect(game.callbacks.onGameOver).toHaveBeenCalledWith('won');
    expect(furthestBall).toBeCloseTo(edge);
    expect(furthestBall).toBeLessThanOrEqual(edge + 1e-9);
    expect(furthestPaddle).toBeLessThanOrEqual(edge + 1e-9);
  });

  it('hold a paddle that widens right beside them', () => {
    startOn(DESKTOP);
    game.state.paddleTargetX = 100;
    frames(60);
    game.state.activatePowerUp('wide', game.now());
    for (let index = 0; index < 30; index += 1) {
      game.frame();
      expect(paddleReach()).toBeLessThanOrEqual(wallFace() + 1e-9);
    }
  });
});

describe.each([['desktop', DESKTOP], ['phone', PHONE]] as const)('paddle control on a %s', (_name, screen) => {
  const expectPaddleAt = (side: number) => {
    expect(Math.sign(game.state.paddle.position.x)).toBe(side);
    // The paddle has always stopped a ball's radius short of the edge.
    expect(paddleReach()).toBeCloseTo(playEdge() - BALL_RADIUS, 2);
  };

  it.each(['mouse', 'touch'])('reaches both edges by %s', pointerType => {
    startOn(screen);
    for (const side of [-1, 1]) {
      const clientX = side < 0 ? 0 : window.innerWidth;
      window.dispatchEvent(new PointerEvent('pointermove', { clientX, pointerType }));
      frames(60);
      expectPaddleAt(side);
    }
  });

  it('reaches both edges with the touch buttons, and turns back at once', () => {
    startOn(screen);
    for (const side of [-1, 1] as const) {
      game.scene.setTouchDirection(side);
      frames(120);
      expectPaddleAt(side);
      game.scene.setTouchDirection(side < 0 ? 1 : -1);
      frames(5);
      expect(paddleReach()).toBeLessThan(playEdge() - BALL_RADIUS - 0.1);
    }
  });

  it('follows the pointer to the same spot on screen', () => {
    startOn(screen);
    window.dispatchEvent(new PointerEvent('pointermove', { clientX: window.innerWidth * 0.55 }));
    frames(60);
    expect(game.state.paddle.position.x).toBeCloseTo(0.1 * screenEdge(), 2);
  });
});

describe('resizing during a game', () => {
  it.each([-1, 1])('brings a flying ball back inside a smaller play area (side %i)', side => {
    startOn(DESKTOP);
    game.state.paddleTargetX = side * 100;
    frames(60);
    game.fly(side * (wallFace() - BALL_RADIUS), 0, side * 0.1, 0.1);
    setScreen(PHONE);
    // Checked before the next frame, because a paused game draws without moving anything.
    expect(ballReach()).toBeLessThanOrEqual(screenEdge() + 1e-9);
    expect(paddleReach()).toBeLessThanOrEqual(screenEdge() + 1e-9);
    game.frame();
    expect(ballReach()).toBeLessThanOrEqual(screenEdge() + 1e-9);
  });

  it('keeps a ball waiting to launch on the paddle, even while paused', () => {
    startOn(DESKTOP);
    game.state.paddleTargetX = 100;
    frames(60);
    game.scene.pause();
    setScreen(PHONE);
    expect(game.state.ball.position.x).toBe(game.state.paddle.position.x);
    expect(ballReach()).toBeLessThanOrEqual(screenEdge());
  });

  it('keeps the ball on a phone screen when it bounces off the outer side of a brick', () => {
    startOn(PHONE);
    const brick = game.state.bricks.reduce((outer, next) => (next.position.x > outer.position.x ? next : outer));
    // The gap between the bricks and the edge is narrower than the ball.
    game.fly(screenEdge() - BALL_RADIUS, brick.position.y, -0.1, 0.01);
    game.frame();
    expect(ballReach()).toBeLessThanOrEqual(screenEdge() + 1e-9);
  });

  it('holds the ball while the screen keeps changing size', () => {
    startOn(DESKTOP);
    const screens = [PHONE, [768, 1024], [1280, 720], [430, 932], DESKTOP] as const;
    let index = 0;
    autoplay(game, 6_000, () => {
      if (index % 97 === 0) setScreen(screens[(index / 97) % screens.length]);
      index += 1;
      expect(ballReach()).toBeLessThanOrEqual(playEdge() + 1e-9);
    });
    expect(index).toBeGreaterThan(5_000);
  });
});
