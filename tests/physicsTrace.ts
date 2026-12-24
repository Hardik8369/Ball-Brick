import { createHash } from 'node:crypto';
import { vi } from 'vitest';
import type { Difficulty } from '../src/game/ArcadeScene';
import type { Harness } from './sceneHarness';

/** Frame lengths that add up without rounding, so a frame's length never depends on when it happens. */
const FRAME_LENGTHS = [16.5, 16.75, 16.5, 8.25, 16.5, 33.5, 16.75, 6.875, 16.5, 50];
const SAMPLE_EVERY = 500;
const MAX_STEPS = 60_000;

interface SteppedScene {
  step(delta: number, timestamp: number): void;
  score: number;
  lives: number;
  level: number;
  powerUps: { kind: string; mesh: { position: { x: number; y: number } } }[];
}

export interface PhysicsTrace {
  steps: number;
  /** Covers the full precision of every number in every step. */
  hash: string;
  /** Some of the steps in readable form, to find where two traces part. */
  samples: number[][];
  /** The step in which the boss was defeated, and how many bricks were left then. */
  bossDefeats: [step: number, bricksLeft: number][];
  finalScore: number;
}

/**
 * Plays a whole campaign and records the state after every physics step.
 * `physics.fixture.json` holds the traces of the game as it was before the graphics were redone.
 */
export function recordTrace(createGame: (difficulty: Difficulty) => Harness, difficulty: Difficulty, seed: number): PhysicsTrace {
  let value = 0;
  vi.spyOn(Math, 'random').mockImplementation(() => {
    value = (value * 1_664_525 + 1_013_904_223) % 4_294_967_296;
    return value / 4_294_967_296;
  });
  const game = createGame(difficulty);
  const scene = game.scene as unknown as SteppedScene;
  // The recorded game knew only these three power-ups, and chose between them like this.
  game.state.choosePowerUp = () => (['wide', 'life', 'slow'] as const)[Math.floor(Math.random() * 3)];
  const originalStep = scene.step.bind(scene);
  const hash = createHash('sha256');
  const samples: number[][] = [];
  const bossDefeats: PhysicsTrace['bossDefeats'] = [];
  let steps = 0;
  let aim = 0;
  let hadBoss = false;
  game.state.lives = 99;
  // A whole number, so adding frame lengths to it never rounds either.
  game.skip(1024 - game.now());

  scene.step = (delta, timestamp) => {
    // Three.js draws from Math.random for every object it creates. A fresh seed per step keeps that out of the game.
    value = (seed * 7_919 + steps * 104_729) % 4_294_967_296;
    for (let warmUp = 0; warmUp < 4; warmUp += 1) Math.random();
    if (!game.state.ballInFlight) game.state.launchBall();
    if (steps % 40 === 0) aim = (Math.random() - 0.5) * 2.1;
    game.state.paddleTargetX = game.state.ball.position.x + aim;
    originalStep(delta, timestamp);
    const { ball, paddle, velocityX, velocityY, bricks } = game.state;
    const state = [
      delta, timestamp, ball.position.x, ball.position.y, velocityX, velocityY, paddle.position.x, paddle.scale.x,
      scene.score, scene.lives, scene.level, bricks.length,
      ...bricks.map(brick => Number(brick.userData.health)),
      ...scene.powerUps.flatMap(({ kind, mesh }) => [kind.length, mesh.position.x, mesh.position.y]),
    ];
    hash.update(Buffer.from(new Float64Array(state).buffer));
    if (steps % SAMPLE_EVERY === 0) samples.push(state.slice(0, 12));
    const hasBoss = bricks.some(brick => brick.userData.isBoss);
    if (hadBoss && !hasBoss) bossDefeats.push([steps, bricks.length]);
    hadBoss = hasBoss;
    steps += 1;
  };

  // The length follows the physics step, not the drawn frame, so slow motion does not change what a step receives.
  while (steps < MAX_STEPS && game.callbacks.onGameOver.mock.calls.length === 0) {
    game.frame(FRAME_LENGTHS[steps % FRAME_LENGTHS.length]);
  }
  return { steps, hash: hash.digest('hex'), samples, bossDefeats, finalScore: scene.score };
}

export const TRACED_GAMES = [
  ['casual', 1], ['casual', 2], ['standard', 3], ['standard', 4], ['standard', 5], ['expert', 6], ['expert', 7], ['expert', 8],
] as const;
