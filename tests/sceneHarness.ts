import { vi } from 'vitest';
import { ArcadeScene, type ArcadeCallbacks, type ArcadeView, type Difficulty } from '../src/game/ArcadeScene';
import type { PowerUpKind } from '../src/game/PowerSymbols';

export const FRAME_MS = 16.67;

interface TestMesh {
  position: { x: number; y: number };
  scale: { x: number };
  userData: Record<string, unknown>;
}

interface TestWall {
  visible: boolean;
  position: { x: number };
  geometry: { parameters: { width: number } };
}

interface TestBall {
  mesh: TestMesh;
  velocityX: number;
  velocityY: number;
}

/** The private state the tests set up directly to create exact collisions. */
interface SceneInternals {
  balls: TestBall[];
  /** These three belong to the first ball. Most tests need no other. */
  ball: TestMesh;
  paddle: TestMesh;
  bricks: TestMesh[];
  powerUps: { kind: PowerUpKind; mesh: TestMesh }[];
  laser: { bullets: TestMesh[]; guns: { visible: boolean; children: TestMesh[] } };
  score: number;
  endsAt: Record<string, number>;
  bossFight: { mesh: TestMesh; velocityX: number; stage: number; shielded: boolean; shieldUp: boolean; attacks: { mesh: TestMesh; falling: boolean }[] } | null;
  sideWalls: { visible: boolean; children: TestWall[] };
  level: number;
  lives: number;
  velocityX: number;
  velocityY: number;
  paddleTargetX: number;
  ballInFlight: boolean;
  viewHeight: number;
  createBricks(): void;
  removeBricks(): void;
  prepareServe(): void;
  launchBall(): void;
  damageBrick(brick: TestMesh, x: number, timestamp: number): void;
  shrinkBat(timestamp: number): void;
  activatePowerUp(kind: PowerUpKind, timestamp: number): void;
  dropPowerUp(x: number, y: number, kind: PowerUpKind): void;
  choosePowerUp(): PowerUpKind;
}

/** Runs the real scene, advancing its animation loop by hand. Needs a mocked WebGLRenderer. */
export function createHarness(difficulty: Difficulty, view: Partial<ArcadeView> = {}, extraCallbacks: Partial<ArcadeCallbacks> = {}) {
  let nextFrame: FrameRequestCallback = () => undefined;
  let now = 1000;
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { nextFrame = callback; return 1; });
  vi.stubGlobal('cancelAnimationFrame', () => undefined);

  const callbacks = {
    onScoreChange: vi.fn<ArcadeCallbacks['onScoreChange']>(),
    onLivesChange: vi.fn<ArcadeCallbacks['onLivesChange']>(),
    onLevelChange: vi.fn<ArcadeCallbacks['onLevelChange']>(),
    onPowerUp: vi.fn<ArcadeCallbacks['onPowerUp']>(),
    onPowerUpCollected: vi.fn<ArcadeCallbacks['onPowerUpCollected']>(),
    onBallReady: vi.fn<ArcadeCallbacks['onBallReady']>(),
    onSound: vi.fn<ArcadeCallbacks['onSound']>(),
    onBossHealthChange: vi.fn<ArcadeCallbacks['onBossHealthChange']>(),
    onGameOver: vi.fn<ArcadeCallbacks['onGameOver']>(),
  };
  const scene = new ArcadeScene(document.createElement('div'), { ...callbacks, ...extraCallbacks }, {
    getInsets: () => ({ top: 0, bottom: 0 }),
    prefersReducedMotion: () => false,
    allowsShake: () => true,
    getGraphics: () => 'medium',
    ...view,
  });
  const state = scene as unknown as SceneInternals;
  Object.defineProperties(state, {
    ball: { get: () => state.balls[0].mesh },
    velocityX: { get: () => state.balls[0].velocityX, set: (value: number) => { state.balls[0].velocityX = value; } },
    velocityY: { get: () => state.balls[0].velocityY, set: (value: number) => { state.balls[0].velocityY = value; } },
  });
  const frame = (milliseconds = FRAME_MS) => { now += milliseconds; nextFrame(now); };
  frame();
  scene.start(difficulty);

  return {
    scene,
    state,
    callbacks,
    frame,
    now: () => now,
    skip: (milliseconds: number) => { now += milliseconds; },
    speed: () => Math.hypot(state.velocityX, state.velocityY),
    speeds: () => state.balls.map(ball => Math.hypot(ball.velocityX, ball.velocityY)),
    fly: (x: number, y: number, velocityX: number, velocityY: number) => {
      state.ball.position.x = x;
      state.ball.position.y = y;
      state.velocityX = velocityX;
      state.velocityY = velocityY;
      state.ballInFlight = true;
    },
    loadLevel: (level: number) => {
      state.level = level;
      state.removeBricks();
      state.createBricks();
    },
  };
}

export type Harness = ReturnType<typeof createHarness>;

/** Makes Math.random repeatable. */
export function seedRandom(seed: number): void {
  let value = seed;
  vi.spyOn(Math, 'random').mockImplementation(() => {
    value = (value * 1_664_525 + 1_013_904_223) % 4_294_967_296;
    return value / 4_294_967_296;
  });
}

/** Plays with a slightly inaccurate paddle until the campaign ends, or the frame limit is reached. */
export function autoplay(game: Harness, maxFrames: number, onFrame: () => void): void {
  let aim = 0;
  game.state.lives = 99;
  for (let index = 0; index < maxFrames && game.callbacks.onGameOver.mock.calls.length === 0; index += 1) {
    if (!game.state.ballInFlight) game.state.launchBall();
    if (index % 40 === 0) aim = (Math.random() - 0.5) * 1.6;
    game.state.paddleTargetX = game.state.ball.position.x + aim;
    game.frame();
    onFrame();
  }
}
