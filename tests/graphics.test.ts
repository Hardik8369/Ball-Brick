// @vitest-environment jsdom
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GraphicsQuality } from '../src/game/graphics';
import { SLOW_MOTION_MS } from '../src/game/SlowMotion';
import { FakeRenderer } from './fakeRenderer';
import { createHarness, seedRandom, type Harness } from './sceneHarness';

vi.mock('three', async importOriginal => ({
  ...await importOriginal<typeof import('three')>(),
  WebGLRenderer: (await import('./fakeRenderer')).FakeRenderer,
}));

interface Look {
  scene: THREE.Scene;
  sun: THREE.DirectionalLight;
  glow: { mesh: THREE.Mesh };
  bloom: { apply(renderer: unknown): void } | null;
  playing: boolean;
}

let game: Harness;
const look = () => game.scene as unknown as Look;
const frames = (count: number) => { for (let index = 0; index < count; index += 1) game.frame(); };

beforeEach(() => seedRandom(5));
afterEach(() => {
  game.scene.dispose();
  FakeRenderer.onRender = null;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** Everything that breaking bricks have left on the screen. */
function remains() {
  const meshes = look().scene.children.filter(child => child instanceof THREE.InstancedMesh && child.name.startsWith('break-')) as THREE.InstancedMesh[];
  return meshes.flatMap(mesh => Array.from({ length: mesh.count }, (_, index) => {
    const matrix = new THREE.Matrix4();
    mesh.getMatrixAt(index, matrix);
    const color = new THREE.Color();
    mesh.getColorAt(index, color);
    return {
      kind: mesh.name.replace('break-', ''), mesh, color, position: new THREE.Vector3().setFromMatrixPosition(matrix),
      size: new THREE.Vector3().setFromMatrixScale(matrix), opacity: mesh.geometry.getAttribute('fade').getX(index), flash: mesh.geometry.getAttribute('fade').getY(index),
    };
  }));
}
const kinds = () => remains().map(({ kind }) => kind);

type Brick = Harness['state']['bricks'][number];
/** Sends the ball into a brick from below. */
function hit(brick: Brick) {
  game.fly(brick.position.x, brick.position.y - Number(brick.userData.height) / 2 - 0.25, 0, 0.12);
  game.frame();
}
/** Keeps one brick and a spare that is out of reach, so that breaking it does not clear the level. */
function isolate(find: (brick: Brick) => boolean) {
  // The invisible pieces that warm up the graphics card are gone after a few frames.
  frames(5);
  const { bricks } = game.state;
  const brick = bricks.find(find)!;
  const spare = bricks.find(other => other !== brick && !other.userData.isBoss)!;
  game.state.bricks = [brick, spare];
  brick.position.x = 0;
  brick.position.y = 1;
  spare.position.x = 3;
  spare.position.y = 5;
  return brick;
}
const isMadeOf = (surface: string) => (brick: Brick) => brick.userData.surface === surface;
const lastSound = () => game.callbacks.onSound.mock.lastCall?.[0];

/** Breaks a brick far from everything else and keeps the ball out of the way. */
function breakOne(find: (brick: Brick) => boolean) {
  const brick = isolate(find) as Brick & THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  brick.userData.health = 1;
  hit(brick);
  expect(game.state.bricks).not.toContain(brick);
  return brick;
}

describe('breaking bricks', () => {
  it.each(['glass', 'stone'] as const)('has the sound of %s', surface => {
    game = createHarness('standard');
    hit(isolate(isMadeOf(surface)));
    expect(lastSound()).toBe(surface);
  });

  it('flashes, pops slightly bigger and shrinks away with a few sparkles', () => {
    game = createHarness('standard');
    breakOne(isMadeOf('glass'));
    expect(kinds().filter(kind => kind === 'body-glass')).toHaveLength(1);
    expect(kinds().filter(kind => kind === 'sparkle').length).toBeLessThanOrEqual(6);
    const widths: number[] = [];
    const body = () => remains().find(({ kind }) => kind === 'body-glass');
    expect(body()!.flash).toBeGreaterThan(0.2);
    for (let shown = body(); shown; shown = body()) {
      widths.push(shown.size.x / 0.72);
      // It appears where the brick was.
      expect(shown.position.y).toBeCloseTo(1, 1);
      game.frame();
    }
    expect(Math.max(...widths)).toBeGreaterThan(1.05);
    expect(Math.max(...widths)).toBeLessThan(1.15);
    expect(widths.at(-1)).toBeLessThan(0.3);
  });

  it('is over in a third of a second', () => {
    game = createHarness('standard');
    breakOne(isMadeOf('stone'));
    expect(remains().length).toBeGreaterThan(0);
    frames(21);
    expect(remains()).toHaveLength(0);
  });

  it('stays behind the ball, the paddle and power-ups', () => {
    game = createHarness('expert');
    const paddle = new THREE.Box3().setFromObject(game.state.paddle as unknown as THREE.Object3D);
    for (const surface of ['glass', 'stone', 'metal']) {
      game.loadLevel(1);
      breakOne(isMadeOf(surface));
      for (let index = 0; index < 10; index += 1) {
        for (const { kind, position, size, mesh } of remains()) {
          // Sparkles are flat, so their size adds no depth.
          const front = position.z + (kind === 'sparkle' ? 0 : size.z / 2);
          // Only the flashing brick reaches further forward. It stays in its place, above the paddle, and behind a gem's front.
          expect(front).toBeLessThan(kind.startsWith('body') ? 0.7 : paddle.min.z);
          expect(mesh.renderOrder).toBeLessThan((game.state.ball as unknown as THREE.Mesh).renderOrder - 2);
          expect((mesh.material as THREE.Material).depthTest).toBe(true);
        }
        game.frame();
      }
    }
  });

  it('looks different for glass, stone and metal', () => {
    game = createHarness('expert');
    const looks = ['glass', 'stone', 'metal'].map(surface => {
      game.loadLevel(1);
      const brick = isolate(isMadeOf(surface)) as Brick & THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
      // The same colour, so that only the material can make a difference.
      brick.material.color.set(0x3366cc);
      brick.userData.health = 1;
      frames(30);
      hit(brick);
      const [body] = remains().filter(({ kind }) => kind.startsWith('body'));
      return { sparkles: kinds().filter(kind => kind === 'sparkle').length, flash: body.flash };
    });
    const [glass, stone, metal] = looks;
    expect(new Set(looks.map(({ sparkles }) => sparkles)).size).toBe(3);
    expect(glass.flash).toBeGreaterThan(metal.flash);
    expect(metal.flash).toBeGreaterThan(stone.flash);
  });

  it('never fills the screen when many bricks break at once', () => {
    game = createHarness('standard');
    for (let round = 0; round < 30; round += 1) {
      hit(game.state.bricks.at(-1)!);
      expect(remains().length).toBeLessThanOrEqual(6 * 7);
      if (game.state.bricks.length < 3) game.loadLevel(1);
    }
  });

  it('is left out when the player prefers reduced motion', () => {
    game = createHarness('standard', { prefersReducedMotion: () => true });
    breakOne(isMadeOf('glass'));
    expect(remains()).toHaveLength(0);
  });

  it('cracks an armoured brick on the first hit and breaks it on the second', () => {
    game = createHarness('expert');
    const brick = isolate(candidate => candidate.userData.isArmored === true) as Brick & THREE.Object3D;
    hit(brick);
    expect(brick.getObjectByName('cracks')).toBeDefined();
    expect(game.state.bricks).toContain(brick);
    expect(remains()).toHaveLength(0);
    expect(lastSound()).toBe('metal');
    hit(brick);
    expect(game.state.bricks).not.toContain(brick);
    expect(kinds()).toContain('body-metal');
  });
});

it('gives walls, the ceiling and the paddle their own sounds', () => {
  game = createHarness('standard');
  game.state.bricks.forEach(brick => { brick.position.y = 30; });
  game.fly(0, 0, 5, 0);
  game.frame();
  expect(lastSound()).toBe('wall');
  game.callbacks.onSound.mockClear();
  game.fly(0, game.state.viewHeight / 2 - 0.2, 0, 0.1);
  game.frame();
  expect(lastSound()).toBe('wall');
  game.fly(game.state.paddle.position.x, game.state.paddle.position.y + 0.45, 0, -0.1);
  game.frame();
  expect(lastSound()).toBe('paddle');
});

describe('the ball', () => {
  it.each(['low', 'medium', 'high'] as const)('is drawn after and on top of everything else with %s graphics', graphics => {
    game = createHarness('expert', { getGraphics: () => graphics });
    hit(isolate(isMadeOf('stone')));
    const ball = game.state.ball as unknown as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    const parts = new Set<THREE.Object3D>();
    ball.traverse(part => { parts.add(part); });
    // Without the depth test nothing can cover it. See-through things are drawn last, in this order.
    for (const part of parts as Set<THREE.Mesh<THREE.BufferGeometry, THREE.Material>>) {
      expect(part.material).toMatchObject({ depthTest: false, transparent: true });
    }
    look().scene.traverse(thing => {
      if (thing instanceof THREE.Mesh && !parts.has(thing)) expect(thing.renderOrder).toBeLessThan(ball.renderOrder - 1);
    });
  });
});

describe('graphics quality', () => {
  it('decides on shadows, glow, bloom and sharpness, and changes at once', () => {
    let graphics: GraphicsQuality = 'low';
    vi.stubGlobal('devicePixelRatio', 3);
    game = createHarness('standard', { getGraphics: () => graphics });
    const measure = () => {
      game.frame();
      const { sun, glow, bloom } = look();
      return { shadows: sun.castShadow && sun.shadow.mapSize.x, glow: glow.mesh.visible, bloom: bloom !== null, ratio: FakeRenderer.pixelRatio };
    };
    expect(measure()).toEqual({ shadows: false, glow: false, bloom: false, ratio: 1 });
    graphics = 'medium';
    expect(measure()).toEqual({ shadows: 1024, glow: true, bloom: false, ratio: 1.5 });
    graphics = 'high';
    expect(measure()).toEqual({ shadows: 2048, glow: true, bloom: true, ratio: 2 });
    graphics = 'low';
    expect(measure()).toEqual({ shadows: false, glow: false, bloom: false, ratio: 1 });
  });
});

describe('the last hit on the boss', () => {
  const onSlowMotion = vi.fn();
  function defeatBoss(reducedMotion = false, alone = false) {
    onSlowMotion.mockClear();
    game = createHarness('standard', { prefersReducedMotion: () => reducedMotion }, { onSlowMotion });
    game.loadLevel(5);
    const boss = isolate(brick => brick.userData.isBoss === true);
    if (alone) game.state.bricks = [boss];
    boss.userData.health = 2;
    const ready = () => { Object.assign(game.state.bossFight!, { shieldUp: false, stage: 3 }); };
    ready();
    hit(boss);
    expect(onSlowMotion).not.toHaveBeenCalled();
    frames(20);
    ready();
    hit(boss);
    expect(game.state.bricks).not.toContain(boss);
  }
  const drawnHeights = (count: number) => {
    const heights: number[] = [];
    FakeRenderer.onRender = () => { heights.push(game.state.ball.position.y); };
    frames(count);
    FakeRenderer.onRender = null;
    return heights;
  };

  it('slows the picture down for a moment, then returns to normal speed', () => {
    defeatBoss();
    expect(onSlowMotion).toHaveBeenCalledExactlyOnceWith(SLOW_MOTION_MS);
    expect(SLOW_MOTION_MS).toBeLessThanOrEqual(1000);
    const speed = game.speed();
    const heights = drawnHeights(80);
    const moves = heights.slice(1).map((height, index) => heights[index] - height);
    // The picture freezes for the impact. Then the ball glides a fifth of the usual way in each frame.
    for (const move of moves.slice(0, 3)) expect(move).toBeCloseTo(0, 5);
    for (const move of moves.slice(5, 25)) expect(move).toBeCloseTo(speed * 0.2, 5);
    for (const move of moves.slice(60)) expect(move).toBeCloseTo(speed, 5);
    expect(Math.min(...moves)).toBeGreaterThanOrEqual(-1e-9);
    expect(Math.max(...moves)).toBeLessThan(speed * 2);
  });

  it('does not use up the time of a running power-up', () => {
    defeatBoss();
    game.state.activatePowerUp('wide', game.now());
    game.state.bricks[0].position.y = 40;
    const start = game.now();
    while (game.state.paddle.scale.x === 1.5) {
      game.fly(0, 0, 0, 0.001);
      game.frame();
    }
    const lasted = game.now() - start;
    expect(lasted).toBeGreaterThan(10_300);
    expect(lasted).toBeLessThan(10_000 + SLOW_MOTION_MS);
  });

  it('waits while the game is paused', () => {
    defeatBoss();
    frames(5);
    game.scene.pause();
    const held = new Set(drawnHeights(100).map(height => height.toFixed(9)));
    expect(held.size).toBe(1);
    game.scene.resume();
    const [first, second] = drawnHeights(2);
    expect(first - second).toBeLessThan(game.speed() * 0.5);
  });

  it('reports the win at once, so the score is saved without delay', () => {
    defeatBoss(false, true);
    expect(game.callbacks.onGameOver).toHaveBeenCalledExactlyOnceWith('won');
    expect(kinds()).toContain('body-metal');
  });

  it('keeps normal speed when the player prefers reduced motion', () => {
    defeatBoss(true);
    expect(onSlowMotion).not.toHaveBeenCalled();
    const heights = drawnHeights(3);
    expect(heights[0] - heights[1]).toBeCloseTo(game.speed(), 5);
  });

  it('does not carry over into a new game', () => {
    defeatBoss(false, true);
    game.scene.start('standard');
    game.state.launchBall();
    const heights = drawnHeights(3);
    expect(heights[2] - heights[1]).toBeCloseTo(game.state.velocityY, 5);
  });
});
