// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { App } from '../src/App';

/** The real page with the real game in it. Only the graphics card and the server are replaced. */
interface Game {
  ballInFlight: boolean;
  level: number;
  balls: { mesh: { position: { x: number } } }[];
  paddle: { position: { x: number } };
  bricks: { userData: { health: number; isBoss?: boolean } }[];
  damageBrick(brick: unknown, x: number, timestamp: number): void;
  activatePowerUp(kind: string, timestamp: number): void;
}
const held = vi.hoisted(() => ({ game: null as unknown }));
const game = () => held.game as Game;

vi.mock('three', async importOriginal => ({
  ...await importOriginal<typeof import('three')>(),
  WebGLRenderer: (await import('./fakeRenderer')).FakeRenderer,
}));
vi.mock('../src/game/ArcadeScene', async importOriginal => {
  const original = await importOriginal<typeof import('../src/game/ArcadeScene')>();
  return { ...original, ArcadeScene: class extends original.ArcadeScene {
    constructor(...options: ConstructorParameters<typeof original.ArcadeScene>) { super(...options); held.game = this; }
  } };
});

const HINT = 'Tap or press a key to launch';
let clock: number;
let nextFrame: FrameRequestCallback;

// The real game takes a moment to load.
beforeAll(async () => { await import('../src/game/ArcadeScene'); }, 30_000);
beforeEach(() => {
  clock = 10_000;
  localStorage.clear();
  localStorage.setItem('ball-brick.player-profile.v1', JSON.stringify({ name: 'Tester', age: 30 }));
  vi.stubGlobal('fetch', async (url: string) => new Response(JSON.stringify(url === '/api/sessions' ? { id: 'one' } : url === '/api/scores' ? { scores: [] } : {})));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Lets the page's timers and the game run together. */
function pass(milliseconds: number) {
  for (let left = milliseconds; left > 0; left -= 50) {
    clock += 50;
    act(() => { vi.advanceTimersByTime(50); nextFrame(clock); });
  }
}

/** Lets the page's own requests finish until a button appears. */
async function findButton(name: string | RegExp, milliseconds: number) {
  const PATIENCE = 200;
  for (let round = 0; round < PATIENCE && !screen.queryByRole('button', { name }); round += 1) {
    await act(async () => { await new Promise(resolve => setImmediate(resolve)); vi.advanceTimersByTime(milliseconds); });
  }
  return screen.getByRole('button', { name });
}

async function finishLevel(from: number) {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { nextFrame = callback; return 1; });
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
  render(<App />);
  fireEvent.click(await findButton(/Play game/, 500));
  await findButton('Pause game', 0);
  vi.spyOn(Math, 'random').mockReturnValue(0.9);
  for (let level = 1; level <= from; level += 1) {
    // Level 1 shows the same hint as all others, once its name has passed.
    pass(1_900);
    if (level === 1) expect(screen.getByText(HINT)).toBeTruthy();
    fireEvent.pointerDown(document.body);
    expect(game().ballInFlight).toBe(true);
    if (level === from) act(() => { game().activatePowerUp('wide', clock); });
    act(() => { for (const brick of [...game().bricks]) { brick.userData.health = 1; game().damageBrick(brick, 0, clock); } });
    expect(game().level).toBe(level + 1);
    expect(screen.getByText(`Level ${level} complete`)).toBeTruthy();
    if (level < from) pass(1_750);
  }
}
const timerRuns = () => !document.querySelector('.hud')!.classList.contains('hud-waiting');

it.each([[1, 2, 'Sunset Dunes'], [2, 3, 'Mint Meadow'], [3, 4, null], [4, 5, null]] as const)('from level %i to level %i, the page shows the celebration, the intro and then the launch hint', async (from, to, name) => {
  await finishLevel(from);
  pass(1_600);
  expect(screen.getByText(`Level ${from} complete`)).toBeTruthy();
  pass(150);
  expect(screen.queryByText(`Level ${from} complete`)).toBeNull();
  expect(screen.queryByRole('timer')).toBeNull();
  expect(document.querySelector('.level-intro')!.textContent).toContain(`Level ${to}${name ?? ''}`);
  pass(1_900);
  expect(document.querySelector('.level-intro')).toBeNull();
  expect(screen.getByText(HINT)).toBeTruthy();
  pass(20_000);
  expect(screen.getByText(HINT)).toBeTruthy();
  expect(game().ballInFlight).toBe(false);
  expect(timerRuns()).toBe(false);
  fireEvent.pointerDown(document.body);
  pass(50);
  expect(game().ballInFlight).toBe(true);
  expect(screen.queryByText(HINT)).toBeNull();
  expect(timerRuns()).toBe(true);
});

it.each([
  ['click', () => fireEvent.pointerDown(document.querySelector('.level-complete')!)],
  ['Enter', () => fireEvent.keyDown(document.body, { key: 'Enter' })],
  ['Space', () => fireEvent.keyDown(document.body, { key: ' ' })],
])('the %s that closes the celebration does not launch the ball, nor does a second one', async (_name, close) => {
  await finishLevel(1);
  pass(400);
  close();
  expect(screen.queryByText('Level 1 complete')).toBeNull();
  expect(game().ballInFlight).toBe(false);
  pass(200);
  fireEvent.pointerDown(document.body);
  fireEvent.keyDown(document.body, { key: ' ' });
  pass(500);
  expect(game().ballInFlight).toBe(false);
  fireEvent.keyDown(document.body, { key: ' ' });
  expect(game().ballInFlight).toBe(true);
});

it.each([
  ['the pause button', () => fireEvent.click(screen.getByRole('button', { name: 'Pause game' }))],
  ['switching tabs', () => { fireEvent.blur(window); fireEvent.focus(window); }],
])('after %s and Resume, the ball still waits on the bat', async (_name, pause) => {
  await finishLevel(1);
  pass(4_000);
  pause();
  expect(screen.getByRole('dialog', { name: 'Paused' })).toBeTruthy();
  pass(5_000);
  fireEvent.click(screen.getByRole('button', { name: 'Resume game' }));
  pass(2_400);
  expect(screen.getByText(HINT)).toBeTruthy();
  pass(5_000);
  expect(game().ballInFlight).toBe(false);
  expect(game().balls[0].mesh.position.x).toBeCloseTo(game().paddle.position.x, 10);
  expect(timerRuns()).toBe(false);
  fireEvent.pointerDown(document.body);
  expect(game().ballInFlight).toBe(true);
});
