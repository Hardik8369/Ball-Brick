// @vitest-environment jsdom
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DROP_SHARES, MAX_TURN, POWER_UP_KINDS, POWER_UPS, type PowerUpKind } from '../src/game/PowerSymbols';
import { createRandom } from '../src/game/random';
import { POINTS } from '../src/game/rules';
import { createHarness, FRAME_MS, seedRandom, type Harness } from './sceneHarness';

vi.mock('three', async importOriginal => ({
  ...await importOriginal<typeof import('three')>(),
  WebGLRenderer: (await import('./fakeRenderer')).FakeRenderer,
}));

type Brick = Harness['state']['bricks'][number];
let game: Harness;
const onTimedPowerUp = vi.fn();

beforeEach(() => { seedRandom(5); onTimedPowerUp.mockClear(); });
afterEach(() => {
  game.scene.dispose();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const begin = (difficulty: 'casual' | 'standard' | 'expert' = 'standard', view = {}) => { game = createHarness(difficulty, view, { onTimedPowerUp }); };
const frames = (count: number, each: () => void = () => undefined) => { for (let index = 0; index < count; index += 1) { game.frame(); each(); } };
const catchPower = (kind: PowerUpKind) => game.state.activatePowerUp(kind, game.now());
const balls = () => game.state.balls;
/** No power-ups drop from broken bricks. */
const noDrops = () => { vi.spyOn(Math, 'random').mockReturnValue(0.9); };
/** Puts the bricks out of reach, but keeps the level going. */
const clearField = () => { game.state.bricks.forEach(brick => { brick.position.y = 50; }); };
/** Keeps only the given bricks and one far away. */
function keep(...bricks: Brick[]) {
  const spare = game.state.bricks.find(brick => !bricks.includes(brick) && !brick.userData.isBoss)!;
  game.state.bricks = [...bricks, spare];
  spare.position.y = 50;
}
function place(ball: Harness['state']['balls'][number], x: number, y: number, velocityX: number, velocityY: number) {
  Object.assign(ball.mesh.position, { x, y });
  Object.assign(ball, { velocityX, velocityY });
}
const looksBurning = () => (game.state.ball as unknown as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>).material.color.getHex() !== 0xffffff;
const visibleParts = (name: PowerUpKind) => (game.scene as unknown as { scene: THREE.Scene }).scene.children.filter(child => child.name === `power-${name}`);

describe('multi-ball', () => {
  it('splits one ball into three at the same speed, on different paths', () => {
    begin();
    clearField();
    game.fly(0, 0, 0.05, 0.12);
    const speed = game.speed();
    catchPower('multi');
    expect(balls()).toHaveLength(3);
    game.speeds().forEach(each => expect(each).toBeCloseTo(speed, 10));
    expect(new Set(balls().map(ball => ball.velocityX.toFixed(3))).size).toBe(3);
    balls().forEach(ball => expect(ball.velocityY).toBeGreaterThan(0));
  });

  it.each([-0.9, -0.5, 0, 0.5, 0.9])('never sends a ball off nearly sideways, from an angle of %f', angle => {
    begin();
    game.fly(0, 0, Math.sin(angle) * 0.15, -Math.cos(angle) * 0.15);
    catchPower('multi');
    const slopes = balls().map(ball => Math.atan2(ball.velocityX, -ball.velocityY));
    slopes.forEach(slope => expect(Math.abs(slope)).toBeLessThanOrEqual(1));
    expect(new Set(slopes.map(slope => slope.toFixed(2))).size).toBe(3);
  });

  it('costs a life only when the last ball is lost', () => {
    begin();
    clearField();
    game.fly(0, 0, 0, 0.12);
    catchPower('multi');
    game.callbacks.onLivesChange.mockClear();
    const lose = () => { place(balls()[0], 0, -game.state.viewHeight / 2 - 0.3, 0, -0.1); game.frame(); };
    lose();
    expect(balls()).toHaveLength(2);
    lose();
    expect(balls()).toHaveLength(1);
    expect(game.state.lives).toBe(3);
    expect(game.state.ballInFlight).toBe(true);
    lose();
    expect(game.callbacks.onLivesChange).toHaveBeenCalledExactlyOnceWith(2);
    expect(balls()).toHaveLength(1);
    expect(game.state.ballInFlight).toBe(false);
  });

  it('fills up to three balls when caught again, never more', () => {
    begin();
    game.fly(0, 0, 0, 0.12);
    catchPower('multi');
    catchPower('multi');
    expect(balls()).toHaveLength(3);
    place(balls()[1], 0, -game.state.viewHeight / 2 - 0.3, 0, -0.1);
    game.frame();
    expect(balls()).toHaveLength(2);
    catchPower('multi');
    expect(balls()).toHaveLength(3);
  });

  it('waits for the launch when it is caught before', () => {
    begin();
    catchPower('multi');
    expect(balls()).toHaveLength(1);
    game.state.launchBall();
    expect(balls()).toHaveLength(3);
  });

  it('continues on separate paths in the next level', () => {
    begin();
    noDrops();
    game.fly(0, -1, 0, 0.12);
    catchPower('multi');
    balls().forEach((ball, index) => place(ball, index - 1, -2, 0.01, 0.12));
    const [last] = game.state.bricks;
    game.state.bricks = [last];
    Object.assign(last.position, { x: 0, y: -1.5 });
    frames(3);
    expect(game.state.level).toBe(2);
    expect(balls()).toHaveLength(3);
    expect(new Set(balls().map(ball => (ball.velocityX / ball.velocityY).toFixed(3))).size).toBe(3);
  });

  it('draws every ball alike and on top of everything else', () => {
    begin();
    game.fly(0, 0, 0, 0.12);
    catchPower('multi');
    catchPower('fire');
    catchPower('laser');
    frames(20);
    const meshes = balls().map(ball => ball.mesh as unknown as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>);
    meshes.forEach(mesh => {
      expect(mesh.visible).toBe(true);
      expect(mesh.material).toMatchObject({ depthTest: false, transparent: true, opacity: 1 });
      expect(mesh.children[0]).toMatchObject({ renderOrder: 11, material: { depthTest: false } });
    });
    const parts = new Set(meshes.flatMap(mesh => [mesh, ...mesh.children]));
    (game.scene as unknown as { scene: THREE.Scene }).scene.traverse(thing => {
      if (thing instanceof THREE.Mesh && !parts.has(thing)) expect(thing.renderOrder).toBeLessThan(11);
    });
  });
});

describe('fireball', () => {
  it.each(['glass', 'stone', 'metal'])('goes straight through %s and earns the usual points', surface => {
    begin('expert');
    noDrops();
    const brick = game.state.bricks.find(({ userData }) => userData.surface === surface)!;
    keep(brick);
    Object.assign(brick.position, { x: 0, y: 1 });
    catchPower('fire');
    game.fly(0, 0, 0.01, 0.14);
    const before = game.state.score;
    frames(20);
    expect(game.state.bricks).not.toContain(brick);
    expect(game.state.velocityY).toBe(0.14);
    expect(game.state.velocityX).toBe(0.01);
    expect(game.state.score - before).toBe(POINTS.brick + (surface === 'metal' ? POINTS.damage : 0));
  });

  it('still bounces off walls, the paddle and the boss, which loses 1 health', () => {
    begin();
    game.loadLevel(5);
    const boss = game.state.bricks.find(brick => brick.userData.isBoss)!;
    keep(boss);
    game.state.bossFight!.shieldUp = false;
    catchPower('fire');
    game.fly(3.75, 0, 0.12, 0.05);
    frames(3);
    expect(game.state.velocityX).toBeLessThan(0);
    game.fly(boss.position.x, boss.position.y - 0.6, 0, 0.14);
    frames(3);
    expect(game.state.velocityY).toBeLessThan(0);
    expect(boss.userData.health).toBe(11);
    game.fly(game.state.paddle.position.x, game.state.paddle.position.y + 0.5, 0, -0.14);
    frames(3);
    expect(game.state.velocityY).toBeGreaterThan(0);
  });

  it('burns every ball for 6 seconds', () => {
    begin();
    noDrops();
    clearField();
    game.fly(0, 0, 0, 0.001);
    catchPower('multi');
    catchPower('fire');
    const start = game.now();
    frames(1);
    expect(looksBurning()).toBe(true);
    const targets = game.state.bricks.slice(0, 3);
    targets.forEach((brick, index) => { Object.assign(brick.position, { x: index * 2 - 2, y: 2 }); });
    balls().forEach((ball, index) => place(ball, index * 2 - 2, 1.4, 0, 0.12));
    frames(8);
    targets.forEach(brick => expect(game.state.bricks).not.toContain(brick));
    balls().forEach(ball => expect(ball.velocityY).toBe(0.12));
    while (looksBurning()) { balls().forEach(ball => place(ball, 0, 0, 0, 0.001)); game.frame(); }
    expect(game.now() - start).toBeGreaterThan(5_990);
    expect(game.now() - start).toBeLessThan(6_050);
    expect(onTimedPowerUp).toHaveBeenLastCalledWith('fire', 0);
  });

  it('may clear a level, and leaves the next one whole', () => {
    begin();
    noDrops();
    const [first, second] = game.state.bricks;
    game.state.bricks = [first, second];
    for (const brick of [first, second]) Object.assign(brick.position, { x: 0, y: 1 });
    catchPower('fire');
    game.fly(0, 0.6, 0, 0.14);
    game.frame();
    expect(game.state.level).toBe(2);
    expect(game.state.bricks).toHaveLength(42);
  });
});

describe('laser bat', () => {
  const bullets = () => game.state.laser.bullets;

  it('shows two guns on the ends of the bat for 8 seconds, and fires by itself', () => {
    begin();
    clearField();
    game.fly(0, 0, 0, 0.001);
    expect(game.state.laser.guns.visible).toBe(false);
    catchPower('laser');
    catchPower('wide');
    const start = game.now();
    let mostBullets = 0;
    while (game.state.laser.guns.visible) {
      game.fly(0, 0, 0, 0.001);
      game.state.paddleTargetX = Math.sin(game.now() / 400) * 2;
      game.frame();
      mostBullets = Math.max(mostBullets, bullets().length);
      const { paddle, laser } = game.state;
      const [left, right] = laser.guns.children.map(gun => gun.position.x - paddle.position.x);
      expect(left).toBeCloseTo(-right, 5);
      expect(right).toBeLessThan(0.95 * paddle.scale.x);
      expect(right).toBeGreaterThan(0.6 * paddle.scale.x);
    }
    expect(game.now() - start).toBeGreaterThan(7_990);
    expect(game.now() - start).toBeLessThan(8_050);
    const shots = game.callbacks.onSound.mock.calls.filter(([name]) => name === 'laser').length;
    expect(shots).toBeGreaterThanOrEqual(8);
    expect(shots).toBeLessThanOrEqual(10);
    expect(mostBullets).toBeGreaterThanOrEqual(2);
    // Bullets that hit nothing are gone soon after.
    frames(80, () => game.fly(0, 0, 0, 0.001));
    expect(bullets()).toHaveLength(0);
  });

  /** Fires one volley at a brick above the left gun. */
  function shootAt(...targets: Brick[]) {
    keep(...targets);
    targets.forEach((brick, index) => { Object.assign(brick.position, { x: -0.75, y: index }); });
    game.fly(3, -3, 0, 0.001);
    catchPower('laser');
    while (bullets().length === 0) game.frame();
    game.state.laser.guns.visible = false;
    frames(60, () => game.fly(3, -3, 0, 0.001));
    expect(bullets()).toHaveLength(0);
  }

  it('hits one brick with each bullet', () => {
    begin();
    noDrops();
    const [near, far] = game.state.bricks;
    shootAt(near, far);
    expect(game.state.bricks).not.toContain(near);
    expect(game.state.bricks).toContain(far);
    expect(game.state.score).toBe(POINTS.brick);
  });

  it('needs two hits for an armoured brick', () => {
    begin('expert');
    noDrops();
    const brick = game.state.bricks.find(({ userData }) => userData.isArmored)!;
    shootAt(brick);
    expect(brick.userData.health).toBe(1);
    shootAt(brick);
    expect(game.state.bricks).not.toContain(brick);
    expect(game.state.score).toBe(POINTS.damage + POINTS.brick);
  });

  it('takes 1 health from the boss, however many bullets and balls hit at once', () => {
    begin();
    noDrops();
    game.loadLevel(5);
    const boss = game.state.bricks.find(brick => brick.userData.isBoss)!;
    keep(boss);
    game.state.bossFight!.shieldUp = false;
    boss.position.y = 0;
    game.fly(0, -3, 0, 0.001);
    catchPower('multi');
    catchPower('laser');
    while (bullets().length === 0) game.frame();
    bullets().forEach(bullet => { bullet.position.y = -0.45; });
    balls().forEach((ball, index) => place(ball, index * 0.6 - 0.6, -0.5, 0, 0.12));
    frames(6);
    expect(boss.userData.health).toBe(11);
    // 250 ms later it can be hit again.
    const wait = Math.ceil(250 / FRAME_MS);
    frames(wait, () => balls().forEach(ball => place(ball, 0, -3, 0, 0.001)));
    place(balls()[0], 0, -0.6, 0, 0.12);
    frames(3);
    expect(boss.userData.health).toBe(10);
  });

  it('can clear a level while the ball waits on the bat', () => {
    begin();
    noDrops();
    const [last] = game.state.bricks;
    game.state.bricks = [last];
    Object.assign(last.position, { x: -0.75, y: -1 });
    catchPower('laser');
    frames(50);
    expect(game.state.level).toBe(2);
    expect(game.state.ballInFlight).toBe(false);
    expect(game.speeds()).toEqual([0]);
    game.state.launchBall();
    expect(game.speed()).toBeCloseTo(0.144, 5);
  });
});

describe('falling symbols', () => {
  it('have a shape and a colour of their own', () => {
    begin();
    const looks = POWER_UP_KINDS.map(kind => {
      game.state.dropPowerUp(0, 0, kind);
      const [symbol] = visibleParts(kind);
      const parts: string[] = [];
      symbol.traverse(part => { if (part instanceof THREE.Mesh) parts.push(part.geometry.type); });
      const size = new THREE.Box3().setFromObject(symbol).getSize(new THREE.Vector3());
      // All about as large as each other, and a real 3D shape.
      expect(Math.max(size.x, size.y)).toBeGreaterThan(0.5);
      expect(Math.max(size.x, size.y)).toBeLessThan(0.95);
      expect(size.z).toBeGreaterThan(0.1);
      return parts.join();
    });
    expect(new Set(looks).size).toBe(6);
    expect(new Set(POWER_UP_KINDS.map(kind => POWER_UPS[kind].color)).size).toBe(6);
  });

  it('turn gently without ever showing their edge, and fall as fast as before', () => {
    begin();
    clearField();
    game.state.dropPowerUp(3, 4, 'slow');
    const [symbol] = visibleParts('slow');
    const turns: number[] = [];
    const start = symbol.position.y;
    frames(120, () => { turns.push(symbol.rotation.y); });
    expect(Math.max(...turns)).toBeGreaterThan(0.4);
    expect(Math.min(...turns)).toBeLessThan(-0.4);
    turns.forEach(turn => expect(Math.abs(turn)).toBeLessThanOrEqual(MAX_TURN));
    expect(start - symbol.position.y).toBeCloseTo(120 * 0.055, 5);
  });

  it('stay in front of the bricks they fall past', () => {
    begin();
    game.state.dropPowerUp(0, 0, 'life');
    const symbol = new THREE.Box3().setFromObject(visibleParts('life')[0]);
    const brick = new THREE.Box3().setFromObject(game.state.bricks[0] as unknown as THREE.Object3D);
    expect(symbol.min.z).toBeGreaterThan(brick.max.z);
  });

  it.each(['casual', 'standard', 'expert'] as const)('drop as often as before on %s, with the strong ones rarer', difficulty => {
    begin(difficulty);
    const counts = Object.fromEntries(POWER_UP_KINDS.map(kind => [kind, 0])) as Record<PowerUpKind, number>;
    vi.spyOn(game.state, 'dropPowerUp').mockImplementation((_x, _y, kind) => { counts[kind] += 1; });
    const random = createRandom(9);
    vi.spyOn(Math, 'random').mockImplementation(random);
    const internals = game.state as unknown as { damageBrick(brick: Brick, x: number, timestamp: number): void };
    let broken = 0;
    while (broken < 6_000) {
      game.loadLevel(1);
      for (const brick of game.state.bricks.slice(1)) {
        brick.userData.health = 1;
        internals.damageBrick(brick, 0, 0);
        broken += 1;
      }
    }
    const drops = Object.values(counts).reduce((sum, count) => sum + count, 0);
    expect(drops / broken).toBeGreaterThan(0.18);
    expect(drops / broken).toBeLessThan(0.22);
    POWER_UP_KINDS.forEach(kind => expect(Math.abs(counts[kind] / drops - DROP_SHARES[difficulty][kind])).toBeLessThan(0.035));
  });

  it('are extra lives as often as before, and strong ones least often on Expert', () => {
    for (const shares of Object.values(DROP_SHARES)) {
      expect(shares.life).toBeCloseTo(1 / 6);
      expect(Object.values(shares).reduce((sum, share) => sum + share, 0)).toBeCloseTo(1);
      for (const strong of ['multi', 'fire', 'laser'] as const) {
        expect(shares[strong]).toBeGreaterThan(0);
        expect(shares[strong]).toBeLessThan(Math.min(shares.wide, shares.slow) / 2);
        expect(DROP_SHARES.expert[strong]).toBeLessThan(DROP_SHARES.casual[strong]);
        expect(DROP_SHARES.expert[strong]).toBeLessThan(DROP_SHARES.standard[strong]);
      }
    }
  });

  it.each(POWER_UP_KINDS)('announce %s by its short name when caught', kind => {
    begin();
    clearField();
    const { paddle } = game.state;
    game.state.dropPowerUp(paddle.position.x, paddle.position.y + 0.5, kind);
    frames(6);
    expect(visibleParts(kind)).toHaveLength(0);
    expect(game.callbacks.onPowerUp).toHaveBeenCalledExactlyOnceWith(POWER_UPS[kind].name);
  });
});

describe('all powers together', () => {
  const TIMED = [['wide', 10_000], ['slow', 8_000], ['fire', 6_000], ['laser', 8_000]] as const;
  const active = () => {
    const { endsAt } = game.state;
    return TIMED.filter(([kind]) => endsAt[kind] > 0).map(([kind]) => kind);
  };
  const hold = () => balls().forEach(ball => place(ball, 0, 0, 0, 0.001));
  function catchAll() {
    begin();
    clearField();
    game.fly(0, 0, 0, 0.12);
    POWER_UP_KINDS.forEach(catchPower);
    expect(active()).toHaveLength(4);
    expect(balls()).toHaveLength(3);
  }

  it.each(TIMED)('start the time of %s again when it is caught again', (kind, duration) => {
    begin();
    clearField();
    game.fly(0, 0, 0, 0.001);
    catchPower(kind);
    const half = Math.floor(duration / 2 / FRAME_MS);
    frames(half, hold);
    catchPower(kind);
    expect(onTimedPowerUp).toHaveBeenLastCalledWith(kind, duration);
    frames(half + 60, hold);
    expect(active()).toEqual([kind]);
    frames(half, hold);
    expect(active()).toEqual([]);
  });

  it('wait while the game is paused', () => {
    catchAll();
    frames(3);
    let clock = 5_000;
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    game.scene.pause();
    const heights = balls().map(ball => ball.mesh.position.y);
    clock += 60_000;
    game.skip(60_000);
    frames(5);
    expect(balls().map(ball => ball.mesh.position.y)).toEqual(heights);
    game.scene.resume();
    frames(5, hold);
    expect(active()).toHaveLength(4);
  });

  it('are gone after a restart and in the menu', () => {
    catchAll();
    frames(30, hold);
    expect(game.state.laser.bullets.length).toBeGreaterThan(0);
    game.scene.start('expert');
    game.frame();
    expect(balls()).toHaveLength(1);
    expect(active()).toEqual([]);
    expect(looksBurning()).toBe(false);
    expect(game.state.laser.guns.visible).toBe(false);
    expect(game.state.laser.bullets).toHaveLength(0);
    expect(game.state.paddle.scale.x).toBe(0.9);
    TIMED.forEach(([kind]) => expect(onTimedPowerUp).toHaveBeenCalledWith(kind, 0));
    catchPower('multi');
    game.scene.start('standard');
    game.state.launchBall();
    expect(balls()).toHaveLength(1);
    catchPower('laser');
    frames(30);
    game.scene.hide();
    expect(game.state.laser.guns.visible).toBe(false);
    expect(game.state.laser.bullets).toHaveLength(0);
  });

  it('keep running after a lost life and in a new level', () => {
    catchAll();
    while (game.state.ballInFlight) { balls().forEach(ball => place(ball, 0, -game.state.viewHeight / 2 - 0.3, 0, -0.1)); game.frame(); }
    expect(active()).toHaveLength(4);
    game.state.launchBall();
    expect(game.speed()).toBeCloseTo(0.132 * 0.72, 5);
    const [last] = game.state.bricks;
    game.state.bricks = [last];
    Object.assign(last.position, { x: 0, y: 1 });
    game.fly(0, 0.6, 0, 0.1);
    frames(2);
    expect(game.state.level).toBe(2);
    expect(active()).toHaveLength(4);
    expect(game.state.laser.bullets).toHaveLength(0);
  });

  it('work with reduced motion: nothing turns or trails, but a fireball still looks different', () => {
    begin('standard', { prefersReducedMotion: () => true });
    clearField();
    game.fly(0, 0, 0, 0.01);
    game.state.dropPowerUp(3, 4, 'fire');
    POWER_UP_KINDS.forEach(catchPower);
    frames(20);
    expect(visibleParts('fire')[0].rotation.y).toBe(0);
    expect(looksBurning()).toBe(true);
    expect(balls()).toHaveLength(3);
    const { effects } = game.scene as unknown as { effects: { flames: { mesh: THREE.Mesh }; trailMesh: THREE.Mesh } };
    expect(effects.flames.mesh.visible).toBe(false);
    expect(effects.trailMesh.visible).toBe(false);
  });

  it('keep every ball within the speed limit through hundreds of paddle hits', () => {
    catchAll();
    for (let round = 0; round < 300; round += 1) {
      if (round % 40 === 0) POWER_UP_KINDS.forEach(catchPower);
      const { paddle } = game.state;
      balls().forEach((ball, index) => place(ball, paddle.position.x + index * 0.3, paddle.position.y + 0.45, ball.velocityX, -Math.abs(ball.velocityY)));
      frames(4);
      if (round % 7 === 0) game.skip(1_500);
      game.speeds().forEach(speed => expect(speed).toBeLessThanOrEqual(0.18 + 1e-9));
    }
  });
});

describe('the number keys', () => {
  const KEYS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
  const pressAll = () => KEYS.forEach(key => ['keydown', 'keyup'].forEach(type => window.dispatchEvent(new KeyboardEvent(type, { key, code: `Digit${key}`, bubbles: true }))));
  function expectNothing() {
    expect(game.state.powerUps).toHaveLength(0);
    expect(game.state.level).toBe(1);
    expect(game.state.score).toBe(0);
    expect(game.state.bossFight).toBeNull();
    expect(balls()).toHaveLength(1);
    expect(game.callbacks.onPowerUp).not.toHaveBeenCalled();
    expect(game.callbacks.onLevelChange).toHaveBeenCalledExactlyOnceWith(1);
  }

  it('never drop a power or skip a level while the ball flies, or while the game is paused', () => {
    begin();
    clearField();
    game.fly(0, 0, 0, 0.01);
    pressAll();
    frames(3);
    expectNothing();
    game.scene.pause();
    pressAll();
    frames(3);
    expectNothing();
  });

  it.each(KEYS)('only launch a waiting ball, like any other key: %s', key => {
    begin();
    clearField();
    window.dispatchEvent(new KeyboardEvent('keydown', { key }));
    expect(game.state.ballInFlight).toBe(true);
    frames(3);
    expectNothing();
  });
});
