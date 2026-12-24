// @vitest-environment jsdom
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bossStage, FIRST_WAIT_FRAMES, WARNING_FRAMES } from '../src/game/Boss';
import { POWER_UP_KINDS } from '../src/game/PowerSymbols';
import { BOSS_SETTINGS, DIFFICULTY_SETTINGS } from '../src/game/rules';
import { createHarness, FRAME_MS, seedRandom, type Harness } from './sceneHarness';

vi.mock('three', async importOriginal => ({
  ...await importOriginal<typeof import('three')>(),
  WebGLRenderer: (await import('./fakeRenderer')).FakeRenderer,
}));

const DIFFICULTIES = ['casual', 'standard', 'expert'] as const;
const originalSize = [window.innerWidth, window.innerHeight];
let game: Harness;
const onTimedPowerUp = vi.fn();

beforeEach(() => {
  Object.assign(window, { innerWidth: 1920, innerHeight: 1080 });
  seedRandom(5);
  onTimedPowerUp.mockClear();
});
afterEach(() => {
  game.scene.dispose();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  [window.innerWidth, window.innerHeight] = originalSize;
});

const fight = () => game.state.bossFight!;
const sounds = () => game.callbacks.onSound.mock.calls.map(([name]) => name);
/** Starts at the boss, with the ball out of the way. */
function meetBoss(difficulty: (typeof DIFFICULTIES)[number] = 'standard', view = {}) {
  game = createHarness(difficulty, view, { onTimedPowerUp });
  game.loadLevel(5);
  hold();
}
const hold = () => game.fly(3, -3, 0, 0.0001);
const frames = (count: number, each: () => void = () => undefined) => { for (let index = 0; index < count; index += 1) { hold(); game.frame(); each(); } };
/** Hits the boss as often as asked, always waiting out the gap between two hits. */
function hurt(times: number) {
  for (let index = 0; index < times; index += 1) {
    fight().shieldUp = false;
    game.state.damageBrick(fight().mesh, 0, game.now());
    game.skip(300);
  }
}
function toStage(stage: number) {
  const third = Number(fight().mesh.userData.maxHealth) / 3;
  hurt(third * (stage - 1));
  expect(fight().stage).toBe(stage);
}
const waitForDrop = () => { let count = 0; while (!fight().attacks.some(({ falling }) => falling)) { frames(1); count += 1; } return count; };

describe('the rules of the boss', () => {
  beforeEach(() => meetBoss());

  it.each(DIFFICULTIES)('give it three equal stages on %s', difficulty => {
    const { bossHealth } = DIFFICULTY_SETTINGS[difficulty];
    const stages = Array.from({ length: bossHealth }, (_, index) => bossStage(bossHealth - index, bossHealth));
    expect(stages).toEqual([1, 2, 3].flatMap(stage => Array.from({ length: bossHealth / 3 }, () => stage)));
  });

  it('get harder with the difficulty', () => {
    const [casual, standard, expert] = DIFFICULTIES.map(difficulty => ({ ...BOSS_SETTINGS[difficulty], ...DIFFICULTY_SETTINGS[difficulty], boss: BOSS_SETTINGS[difficulty].speed }));
    for (const [easier, harder] of [[casual, standard], [standard, expert]]) {
      expect(harder.boss).toBeGreaterThan(easier.boss);
      expect(harder.attackSpeed).toBeGreaterThan(easier.attackSpeed);
      expect(harder.attackEvery).toBeLessThan(easier.attackEvery);
      expect(harder.bossHealth).toBeGreaterThan(easier.bossHealth);
    }
  });
});

describe('the boss', () => {
  it.each([['a desktop', 1920, 1080], ['a phone', 390, 844]])('glides to both sides on %s and leaves room for the ball', (_name, width, height) => {
    Object.assign(window, { innerWidth: width, innerHeight: height });
    meetBoss();
    const places: number[] = [];
    frames(1_500, () => places.push(fight().mesh.position.x));
    const edge = Math.min(8, game.state.viewHeight * width / height) / 2;
    const furthest = Math.max(...places);
    expect(Math.min(...places)).toBeCloseTo(-furthest, 1);
    expect(furthest).toBeGreaterThan(0.5);
    expect(edge - furthest - 2.35 / 2).toBeGreaterThan(0.19 * 2);
    places.slice(1).forEach((x, index) => expect(Math.abs(x - places[index])).toBeLessThan(0.02));
  });

  it('moves faster, attacks more often and looks angrier in every stage', () => {
    const looks = [1, 2, 3].map(stage => {
      meetBoss();
      toStage(stage);
      let fastest = 0;
      frames(1_300, () => { fastest = Math.max(fastest, Math.abs(fight().velocityX)); });
      const boss = fight().mesh as unknown as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
      const brow = boss.children.filter(({ name }) => name === 'brow')[1].rotation.z;
      const look = { fastest, brow, color: boss.material.color.getHex(), attacks: sounds().filter(name => name === 'bossAttack').length };
      game.scene.dispose();
      return look;
    });
    for (const [calmer, angrier] of [[looks[0], looks[1]], [looks[1], looks[2]]]) {
      expect(angrier.fastest).toBeGreaterThan(calmer.fastest * 1.2);
      expect(angrier.attacks).toBeGreaterThan(calmer.attacks);
      expect(angrier.brow).toBeGreaterThan(calmer.brow);
      expect(angrier.color).not.toBe(calmer.color);
    }
    meetBoss();
  });

  it('announces each new stage once', () => {
    meetBoss();
    hurt(11);
    expect(game.callbacks.onPowerUp.mock.calls.map(([message]) => message)).toEqual(['THE BOSS IS ANGRY!', 'THE BOSS IS FURIOUS!']);
    expect(sounds().filter(name => name === 'bossRage')).toHaveLength(2);
  });

  it('is shielded at the start of every stage until its first attack falls', () => {
    meetBoss();
    for (const stage of [1, 2, 3]) {
      expect(fight().shielded).toBe(true);
      const health = fight().mesh.userData.health;
      game.state.damageBrick(fight().mesh, 0, game.now());
      expect(fight().mesh.userData.health).toBe(health);
      expect(sounds().at(-1)).toBe('shield');
      // Attacks of the stage before may still be on their way.
      fight().attacks.splice(0).forEach(() => undefined);
      expect(waitForDrop()).toBeLessThanOrEqual(FIRST_WAIT_FRAMES + WARNING_FRAMES + 2);
      expect(fight().shielded).toBe(false);
      game.skip(300);
      if (stage < 3) hurt(4);
    }
  });

  it('shows an attack in all three stages, even against every strong power at once', () => {
    meetBoss('casual');
    game.state.lives = 99;
    vi.spyOn(Math, 'random').mockReturnValue(0.9);
    const attacked = new Set<number>();
    let count = 0;
    for (; game.state.bossFight && count < 20_000; count += 1) {
      if (!game.state.ballInFlight) game.state.launchBall();
      if (count % 60 === 0) (['multi', 'fire', 'laser'] as const).forEach(kind => game.state.activatePowerUp(kind, game.now()));
      game.state.paddleTargetX = fight().mesh.position.x;
      game.frame();
      if (game.state.bossFight?.attacks.some(({ falling }) => falling)) attacked.add(fight().stage);
    }
    expect(game.state.bossFight).toBeNull();
    expect([...attacked].sort()).toEqual([1, 2, 3]);
    expect(count).toBeGreaterThan(3 * (FIRST_WAIT_FRAMES + WARNING_FRAMES));
  });

  it('pushes a ball it runs into out to the side', () => {
    meetBoss();
    game.state.bricks = game.state.bricks.filter(brick => brick.userData.isBoss);
    frames(30);
    const { mesh, velocityX } = fight();
    expect(velocityX).toBeGreaterThan(0);
    const start = mesh.position.x + 2.35 / 2 + 0.19 + 0.001;
    game.fly(start, mesh.position.y, 0.001, 0.02);
    for (let index = 0; index < 5; index += 1) game.frame();
    expect(game.state.ball.position.x).toBeGreaterThanOrEqual(mesh.position.x + 2.35 / 2 + 0.19 - 0.02);
    expect(Math.abs(game.state.ball.position.y - mesh.position.y)).toBeLessThan(0.2);
  });
});

describe('its attack', () => {
  it('is announced for a second, grows under the boss and then falls slowly', () => {
    meetBoss();
    while (fight().attacks.length === 0) frames(1);
    expect(sounds().at(-1)).toBe('bossWarning');
    const { mesh } = fight().attacks[0];
    let warned = 0;
    while (!fight().attacks[0].falling) {
      expect(Math.abs(mesh.position.x - fight().mesh.position.x)).toBeLessThan(0.01);
      frames(1);
      warned += 1;
    }
    expect(warned * FRAME_MS).toBeGreaterThan(900);
    const from = mesh.position.y;
    frames(20);
    expect(from - mesh.position.y).toBeCloseTo(20 * BOSS_SETTINGS.standard.attackSpeed, 3);
  });

  it.each([['standard', 1], ['expert', 2]] as const)('comes in the last stage of %s as %i at once', (difficulty, count) => {
    meetBoss(difficulty);
    toStage(3);
    fight().attacks.length = 0;
    waitForDrop();
    expect(fight().attacks).toHaveLength(count);
  });

  /** Lets an attack fall right onto the bat, or beside it. */
  function fallOnBat(offset = 0) {
    waitForDrop();
    const { paddle } = game.state;
    Object.assign(fight().attacks[0].mesh.position, { x: paddle.position.x + offset, y: paddle.position.y + 0.6 });
    fight().attacks.length = 1;
    frames(12);
  }

  it.each(DIFFICULTIES)('shrinks the bat for 5 seconds on %s and never costs a life', difficulty => {
    meetBoss(difficulty);
    const { paddleScale, lives } = DIFFICULTY_SETTINGS[difficulty];
    fallOnBat();
    expect(fight().attacks).toHaveLength(0);
    expect(game.state.paddle.scale.x).toBeCloseTo(paddleScale * 0.65);
    expect(onTimedPowerUp).toHaveBeenLastCalledWith('small', 5_000);
    const start = game.now();
    while (game.state.endsAt.small) { fight().attacks.length = 0; frames(1); }
    expect(game.now() - start).toBeLessThan(5_050);
    expect(game.now() - start).toBeGreaterThan(4_700);
    expect(game.state.paddle.scale.x).toBe(paddleScale);
    expect(game.state.lives).toBe(lives);
  });

  it('misses a bat that moved away', () => {
    meetBoss();
    fallOnBat(1.3);
    expect(game.state.paddle.scale.x).toBe(1);
    expect(game.state.endsAt.small).toBe(0);
  });

  it('works together with a wide bat, whichever ends first', () => {
    meetBoss();
    const { state } = game;
    state.activatePowerUp('wide', game.now());
    state.shrinkBat(game.now());
    expect(state.paddle.scale.x).toBeCloseTo(1.5 * 0.65);
    game.skip(5_000);
    frames(1);
    expect(state.paddle.scale.x).toBe(1.5);
    game.skip(3_000);
    state.shrinkBat(game.now());
    game.skip(2_000);
    frames(1);
    expect(state.paddle.scale.x).toBeCloseTo(0.65);
    game.skip(3_000);
    frames(1);
    expect(state.paddle.scale.x).toBe(1);
  });

  it('starts the 5 seconds again with a second hit, and does not shrink the bat twice', () => {
    meetBoss();
    game.state.shrinkBat(game.now());
    game.skip(3_000);
    game.state.shrinkBat(game.now());
    expect(game.state.paddle.scale.x).toBeCloseTo(0.65);
    game.skip(3_000);
    frames(1);
    expect(game.state.paddle.scale.x).toBeCloseTo(0.65);
  });

  it('looks nothing like a power symbol: dark, spiked and always turning', () => {
    meetBoss();
    waitForDrop();
    const mine = fight().attacks[0].mesh as unknown as THREE.Object3D;
    const spikes = mine.getObjectByName('spikes')!;
    expect(spikes.children).toHaveLength(8);
    const before = spikes.rotation.z;
    frames(120);
    expect(spikes.rotation.z - before).toBeGreaterThan(4);
    const body = mine.children.find(child => child instanceof THREE.Mesh && child.geometry.type === 'SphereGeometry') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    expect(body.material.color.getHSL({ h: 0, s: 0, l: 0 }).l).toBeLessThan(0.05);
  });
});

describe('the boss fight', () => {
  function duringAttack(view = {}) {
    meetBoss('standard', view);
    waitForDrop();
    game.state.shrinkBat(game.now());
    frames(3);
  }

  it('waits while the game is paused', () => {
    duringAttack();
    let clock = 5_000;
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    game.scene.pause();
    const picture = () => [fight().mesh.position.x, ...fight().attacks.map(({ mesh }) => mesh.position.y)];
    const before = picture();
    clock += 30_000;
    game.skip(30_000);
    for (let index = 0; index < 20; index += 1) game.frame();
    expect(picture()).toEqual(before);
    game.scene.resume();
    frames(3);
    expect(picture()).not.toEqual(before);
    expect(game.state.paddle.scale.x).toBeCloseTo(0.65);
  });

  it('takes its attacks back when a life is lost, and holds them until the next launch', () => {
    duringAttack();
    game.fly(0, -game.state.viewHeight / 2 - 0.3, 0, -0.1);
    game.frame();
    expect(game.state.lives).toBe(2);
    for (let index = 0; index < 1_000; index += 1) game.frame();
    expect(fight().attacks).toHaveLength(0);
    game.state.launchBall();
    expect(waitForDrop()).toBeGreaterThan(WARNING_FRAMES);
  });

  it('leaves nothing behind when the boss is beaten, after a restart or in the menu', () => {
    const mines = () => (game.scene as unknown as { scene: THREE.Scene }).scene.children.filter(child => child.name === 'boss-attack').length;
    duringAttack();
    expect(mines()).toBeGreaterThan(0);
    hurt(12);
    expect(game.state.bossFight).toBeNull();
    expect(mines()).toBe(0);
    game.scene.dispose();
    for (const leave of [() => game.scene.start('standard'), () => game.scene.hide()]) {
      duringAttack();
      leave();
      expect(game.state.bossFight).toBeNull();
      expect(mines()).toBe(0);
    }
    game.scene.start('standard');
    game.frame();
    expect(game.state.paddle.scale.x).toBe(1);
    expect(onTimedPowerUp).toHaveBeenCalledWith('small', 0);
  });

  it('works with reduced motion: the mine does not spin and nothing shakes', () => {
    duringAttack({ prefersReducedMotion: () => true });
    const mine = fight().attacks[0].mesh as unknown as THREE.Object3D;
    expect(mine.getObjectByName('spikes')!.rotation.z).toBe(0);
    expect((game.scene as unknown as { shakeFrames: number }).shakeFrames).toBe(0);
    expect(game.state.paddle.scale.x).toBeCloseTo(0.65);
  });

  it('works with every power active', () => {
    duringAttack();
    POWER_UP_KINDS.forEach(kind => game.state.activatePowerUp(kind, game.now()));
    game.state.lives = 50;
    for (let index = 0; index < 3_000 && !game.callbacks.onGameOver.mock.calls.length; index += 1) {
      if (!game.state.ballInFlight) game.state.launchBall();
      if (index % 300 === 0) { POWER_UP_KINDS.forEach(kind => game.state.activatePowerUp(kind, game.now())); game.state.shrinkBat(game.now()); }
      game.state.paddleTargetX = game.state.ball.position.x;
      game.frame();
      game.speeds().forEach(speed => expect(speed).toBeLessThanOrEqual(0.18 + 1e-9));
    }
    expect(game.state.score).toBeGreaterThan(0);
  });
});
