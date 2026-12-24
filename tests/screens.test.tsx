// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import type { ArcadeCallbacks, ArcadeView } from '../src/game/ArcadeScene';

const game = vi.hoisted(() => ({
  callbacks: null as unknown,
  view: null as unknown,
  start: vi.fn<(difficulty: string) => void>(),
  pause: vi.fn<() => void>(),
  resume: vi.fn<() => void>(),
}));
const callbacks = () => game.callbacks as ArcadeCallbacks;

vi.mock('../src/game/ArcadeScene', () => ({
  ArcadeScene: class {
    constructor(_host: HTMLElement, sceneCallbacks: unknown, view: unknown) { game.callbacks = sceneCallbacks; game.view = view; }
    start(difficulty: string) {
      game.start(difficulty);
      callbacks().onScoreChange(0);
      callbacks().onLevelChange(1);
    }
    pause() { game.pause(); }
    resume() { game.resume(); }
    hide() {}
    dispose() {}
    setTouchDirection() {}
  },
}));

interface ApiCall { method: string; path: string; body: { score?: number; result?: string } }
let calls: ApiCall[];
/** How many notes the page has played. */
let notes: number;
/** How many times the page has cut off its sound. */
let silenced: number;

const sessions = () => calls.filter(call => call.path === '/api/sessions');
const finishes = () => calls.filter(call => call.path.endsWith('/finish'));
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const press = (name: string | RegExp) => fireEvent.click(button(name));
const panel = (title: string) => screen.getByRole('dialog', { name: title });
const inPanel = (title: string, name: string | RegExp) => within(panel(title)).getByRole('button', { name });

beforeEach(() => {
  calls = [];
  notes = 0;
  silenced = 0;
  let sessionCount = 0;
  localStorage.clear();
  localStorage.setItem('ball-brick.player-profile.v1', JSON.stringify({ name: 'Tester', age: 30 }));
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    calls.push({ method: init.method ?? 'GET', path: url, body: JSON.parse(String(init.body ?? '{}')) });
    const body = url === '/api/sessions' ? { id: `session-${sessionCount += 1}` } : url === '/api/scores' ? { scores: [] } : {};
    return new Response(JSON.stringify(body), { status: 200 });
  });
  const parameter = () => ({ setValueAtTime() {}, exponentialRampToValueAtTime() {} });
  vi.stubGlobal('AudioContext', class {
    state = 'running';
    currentTime = 0;
    destination = {};
    async close() { silenced += 1; }
    createGain() { return { gain: parameter(), connect() {} }; }
    createOscillator() { return { type: '', frequency: parameter(), connect() {}, start() { notes += 1; }, stop() {} }; }
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

async function openMenu() {
  vi.useFakeTimers();
  render(<App />);
  act(() => { vi.advanceTimersByTime(1500); });
  vi.useRealTimers();
  await screen.findByRole('button', { name: /Play game/ });
}
async function play() {
  press(/Play game/);
  await screen.findByRole('button', { name: 'Pause game' });
}
async function playAndPause(score = 700) {
  await openMenu();
  await play();
  await act(async () => { callbacks().onScoreChange(score); });
  press('Pause game');
}
const useFakeTimeouts = () => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
const pass = (milliseconds: number) => act(() => { vi.advanceTimersByTime(milliseconds); });

describe('countdown after a pause', () => {
  it('counts 3, 2, 1 and only then lets the game continue', async () => {
    await playAndPause();
    useFakeTimeouts();
    press('Resume game');
    for (const number of ['3', '2', '1']) {
      expect(screen.getByRole('timer').textContent).toBe(number);
      expect(game.resume).not.toHaveBeenCalled();
      pass(750);
    }
    expect(screen.queryByRole('timer')).toBeNull();
    expect(game.resume).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['pausing again', () => press('Pause game')],
    ['quitting', () => press('Quit to menu')],
  ])('is cancelled by %s', async (_name, interrupt) => {
    await playAndPause();
    useFakeTimeouts();
    press('Resume game');
    pass(1000);
    interrupt();
    pass(10_000);
    expect(screen.queryByRole('timer')).toBeNull();
    expect(game.resume).not.toHaveBeenCalled();
  });
});

describe('confirmations', () => {
  it('shows the score, level and lives while paused', async () => {
    await playAndPause(1250);
    expect(panel('Paused').textContent).toMatch(/1,250.*1\/5/);
    expect(within(panel('Paused')).getByRole('img', { name: '3 lives' })).toBeTruthy();
  });

  it.each([
    ['Restart', 'Restart?'],
    ['Quit to menu', 'Quit?'],
  ])('asks before "%s" and does nothing if the player stays', async (name, question) => {
    await playAndPause();
    fireEvent.click(inPanel('Paused', name));
    expect(panel(question).textContent).toContain('700');
    fireEvent.click(inPanel(question, 'Keep playing'));
    expect(panel('Paused')).toBeTruthy();
    expect(finishes()).toHaveLength(0);
    expect(sessions()).toHaveLength(1);
    expect(game.start).toHaveBeenCalledTimes(1);
  });

  it('saves the score before restarting', async () => {
    await playAndPause();
    fireEvent.click(inPanel('Paused', 'Restart'));
    fireEvent.click(inPanel('Restart?', 'Yes, restart'));
    await waitFor(() => expect(game.start).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(finishes()).toHaveLength(1));
    expect(finishes()[0]).toMatchObject({ path: '/api/sessions/session-1/finish', body: { score: 700, result: 'abandoned' } });
    expect(sessions()).toHaveLength(2);
    await screen.findByRole('button', { name: 'Pause game' });
  });

  it('saves the score before quitting', async () => {
    await playAndPause();
    fireEvent.click(inPanel('Paused', 'Quit to menu'));
    fireEvent.click(inPanel('Quit?', 'Yes, quit'));
    await waitFor(() => expect(finishes()).toHaveLength(1));
    expect(finishes()[0].body).toEqual({ score: 700, result: 'abandoned' });
    expect(button(/Play game/)).toBeTruthy();
  });
});

describe('home button during play', () => {
  it('pauses and asks, and saves nothing until the player confirms', async () => {
    await openMenu();
    await play();
    await act(async () => { callbacks().onScoreChange(900); });
    press('Quit to menu');
    expect(game.pause).toHaveBeenCalledTimes(1);
    expect(panel('Quit?').textContent).toContain('900');
    expect(finishes()).toHaveLength(0);
    fireEvent.click(inPanel('Quit?', 'Yes, quit'));
    await waitFor(() => expect(finishes()).toHaveLength(1));
    expect(finishes()[0]).toMatchObject({ path: '/api/sessions/session-1/finish', body: { score: 900, result: 'abandoned' } });
    expect(button(/Play game/)).toBeTruthy();
  });

  it('keeps the run when the player stays', async () => {
    await openMenu();
    await play();
    press('Quit to menu');
    fireEvent.click(inPanel('Quit?', 'Keep playing'));
    expect(panel('Paused')).toBeTruthy();
    expect(finishes()).toHaveLength(0);
    expect(sessions()).toHaveLength(1);
  });

  it('asks during the countdown too', async () => {
    await playAndPause();
    useFakeTimeouts();
    press('Resume game');
    press('Quit to menu');
    expect(panel('Quit?')).toBeTruthy();
    pass(10_000);
    expect(game.resume).not.toHaveBeenCalled();
    expect(finishes()).toHaveLength(0);
  });
});

describe('leaving the tab or window', () => {
  const setHidden = (hidden: boolean) => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: hidden });
    fireEvent(document, new Event('visibilitychange'));
  };
  const ways: [string, () => void][] = [
    ['another window', () => fireEvent.blur(window)],
    ['another tab', () => setHidden(true)],
  ];
  afterEach(() => { Reflect.deleteProperty(document, 'hidden'); });

  it.each(ways)('pauses and cuts off the sound when switching to %s', async (_name, leave) => {
    await openMenu();
    await play();
    act(() => { callbacks().onSound('level'); });
    leave();
    expect(game.pause).toHaveBeenCalledTimes(1);
    expect(panel('Paused')).toBeTruthy();
    expect(silenced).toBe(1);
    const whenLeaving = notes;
    act(() => { callbacks().onSound('glass'); });
    expect(notes).toBe(whenLeaving);
    expect(finishes()).toHaveLength(0);
  });

  it.each(ways)('stays paused on return from %s, then counts down after Resume', async (_name, leave) => {
    await openMenu();
    await play();
    leave();
    useFakeTimeouts();
    vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    if (document.hidden) setHidden(false);
    else fireEvent.focus(window);
    pass(10_000);
    expect(panel('Paused')).toBeTruthy();
    expect(game.resume).not.toHaveBeenCalled();
    const whenBack = notes;
    press('Resume game');
    expect(screen.getByRole('timer').textContent).toBe('3');
    expect(notes).toBeGreaterThan(whenBack);
    for (let step = 0; step < 3; step += 1) pass(750);
    expect(game.resume).toHaveBeenCalledTimes(1);
  });

  it('stops the countdown', async () => {
    await playAndPause();
    useFakeTimeouts();
    press('Resume game');
    pass(1000);
    fireEvent.blur(window);
    pass(10_000);
    expect(panel('Paused')).toBeTruthy();
    expect(game.resume).not.toHaveBeenCalled();
  });

  it('stops the countdown even in its very last moment', async () => {
    await playAndPause();
    useFakeTimeouts();
    press('Resume game');
    pass(750);
    pass(750);
    // The countdown runs out before React has shown that the game is paused.
    act(() => {
      window.dispatchEvent(new Event('blur'));
      vi.advanceTimersByTime(750);
    });
    expect(panel('Paused')).toBeTruthy();
    expect(game.resume).not.toHaveBeenCalled();
  });

  it('does not start the next level without the player', async () => {
    await openMenu();
    await play();
    useFakeTimeouts();
    act(() => { callbacks().onLevelChange(2); });
    fireEvent.blur(window);
    pass(10_000);
    expect(panel('Paused')).toBeTruthy();
    expect(game.resume).not.toHaveBeenCalled();
    press('Resume game');
    expect(screen.getAllByText('Sunset Dunes').length).toBeGreaterThan(0);
  });

  it('pauses a game that was still starting', async () => {
    await openMenu();
    press(/Play game/);
    fireEvent.blur(window);
    expect(await screen.findByRole('dialog', { name: 'Paused' })).toBeTruthy();
    expect(game.pause).toHaveBeenCalledTimes(1);
  });

  // The game starts in steps: it runs, then its controls appear, then the page reacts to key presses and the like.
  // These switch away in between. A plain event does not make React hurry, unlike fireEvent.
  const switchAway = () => { window.dispatchEvent(new Event('blur')); };

  it('pauses a game that has started but is not on the screen yet', async () => {
    await openMenu();
    let wasShown = true;
    game.start.mockImplementationOnce(() => queueMicrotask(() => {
      wasShown = screen.queryByRole('button', { name: 'Pause game' }) !== null;
      switchAway();
    }));
    press(/Play game/);
    expect(await screen.findByRole('dialog', { name: 'Paused' })).toBeTruthy();
    expect(wasShown).toBe(false);
    expect(game.pause).toHaveBeenCalledTimes(1);
  });

  it('pauses a game whose controls appeared this very moment', async () => {
    await openMenu();
    const observer = new MutationObserver(() => {
      if (!screen.queryByRole('button', { name: 'Pause game' })) return;
      observer.disconnect();
      switchAway();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    press(/Play game/);
    expect(await screen.findByRole('dialog', { name: 'Paused' })).toBeTruthy();
    expect(game.pause).toHaveBeenCalledTimes(1);
  });

  it('keeps an open question open', async () => {
    await playAndPause();
    fireEvent.click(inPanel('Paused', 'Restart'));
    fireEvent.blur(window);
    expect(panel('Restart?')).toBeTruthy();
  });

  it('leaves the menu as it is', async () => {
    await openMenu();
    fireEvent.blur(window);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(button(/Play game/)).toBeTruthy();
  });
});

describe('options', () => {
  it.each(['Back', 'Done'])('return to the pause panel with "%s"', async name => {
    await playAndPause();
    press(/Sound & options/);
    expect(screen.queryByRole('dialog', { name: 'Paused' })).toBeNull();
    fireEvent.click(inPanel('Options', name));
    expect(panel('Paused')).toBeTruthy();
    expect(game.resume).not.toHaveBeenCalled();
  });

  it('return to the menu when opened from there', async () => {
    await openMenu();
    press(/Options/);
    fireEvent.click(inPanel('Options', 'Back'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(button(/Play game/)).toBeTruthy();
  });

  it('keep the current run untouched when the difficulty changes while paused', async () => {
    await playAndPause();
    press(/Sound & options/);
    fireEvent.click(screen.getByRole('radio', { name: /Expert/ }));
    expect(localStorage.getItem('ball-brick.difficulty.v1')).toBe('expert');
    press('Back');
    expect(panel('Paused').textContent).toContain('700');
    expect(within(panel('Paused')).getByRole('img', { name: '3 lives' })).toBeTruthy();

    useFakeTimeouts();
    press('Resume game');
    for (let step = 0; step < 3; step += 1) pass(750);
    vi.useRealTimers();
    expect(game.resume).toHaveBeenCalledTimes(1);
    expect(game.start.mock.calls).toEqual([['standard']]);
    expect(sessions()).toHaveLength(1);
    expect(finishes()).toHaveLength(0);

    press('Quit to menu');
    press('Yes, quit');
    await waitFor(() => expect(finishes()).toHaveLength(1));
    expect(finishes()[0].body.score).toBe(700);
    await play();
    expect(game.start).toHaveBeenLastCalledWith('expert');
  });

  it('apply at once and are remembered on the next visit', async () => {
    await openMenu();
    press(/Options/);
    fireEvent.change(screen.getByRole('slider'), { target: { value: '0.8' } });
    fireEvent.click(screen.getByRole('switch', { name: 'Screen shake' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Sound effects' }));
    cleanup();
    await openMenu();
    press(/Options/);
    expect(screen.getByRole('switch', { name: 'Sound effects' }).getAttribute('aria-checked')).toBe('false');
    expect(screen.getByRole('switch', { name: 'Screen shake' }).getAttribute('aria-checked')).toBe('false');
    fireEvent.click(screen.getByRole('switch', { name: 'Sound effects' }));
    expect((screen.getByRole('slider') as HTMLInputElement).value).toBe('0.8');
  });

  it('offer Low, Medium and High graphics, which reach the running game at once and are remembered', async () => {
    const graphics = () => (game.view as ArcadeView).getGraphics();
    const choice = (name: string) => screen.getByRole('radio', { name }) as HTMLInputElement;
    await playAndPause();
    expect(graphics()).toBe('medium');
    press(/Sound & options/);
    const group = screen.getByRole('group', { name: 'Graphics' });
    expect(within(group).getAllByRole('radio').map(option => (option as HTMLInputElement).value)).toEqual(['low', 'medium', 'high']);
    expect(choice('Medium').checked).toBe(true);
    for (const [name, value] of [['High', 'high'], ['Low', 'low']]) {
      fireEvent.click(choice(name));
      expect(graphics()).toBe(value);
    }
    cleanup();
    await openMenu();
    expect(graphics()).toBe('low');
    press(/Options/);
    expect(choice('Low').checked).toBe(true);
  });

  it('fall back to Medium graphics when the saved value makes no sense', async () => {
    localStorage.setItem('ball-brick.graphics.v1', 'ultra');
    await openMenu();
    expect((game.view as ArcadeView).getGraphics()).toBe('medium');
  });

  it('silence every sound when sound is off, and play again when it is back on', async () => {
    await openMenu();
    press(/Options/);
    const toggle = screen.getByRole('switch', { name: 'Sound effects' });
    fireEvent.click(toggle);
    const whenMuted = notes;
    press('Done');
    await play();
    act(() => { callbacks().onSound('glass'); callbacks().onSound('level'); });
    press('Pause game');
    expect(notes).toBe(whenMuted);
    press(/Sound & options/);
    fireEvent.click(screen.getByRole('switch', { name: 'Sound effects' }));
    expect(notes).toBeGreaterThan(whenMuted);
  });
});

describe('slow motion after the boss', () => {
  const win = () => act(async () => { callbacks().onSlowMotion?.(900); callbacks().onGameOver('won'); });

  it('is over before the result shows, while the score is saved at once', async () => {
    await openMenu();
    await play();
    useFakeTimeouts();
    await win();
    expect(finishes()).toHaveLength(1);
    pass(850);
    expect(screen.queryByRole('dialog')).toBeNull();
    pass(100);
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('can be left with Escape, and does not delay the next result', async () => {
    await openMenu();
    await play();
    await win();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(button(/Play game/)).toBeTruthy();
    await play();
    await act(async () => { callbacks().onGameOver('lost'); });
    expect(screen.getByRole('dialog')).toBeTruthy();
  });
});

it('holds the game between levels and then shows the next one like the first, without a countdown', async () => {
  await openMenu();
  await play();
  useFakeTimeouts();
  act(() => { callbacks().onLevelChange(2); callbacks().onBallReady(true); });
  expect(game.pause).toHaveBeenCalledTimes(1);
  expect(screen.getByText('Level 1 complete')).toBeTruthy();
  pass(1700);
  expect(screen.queryByText('Level 1 complete')).toBeNull();
  expect(document.querySelector('.level-intro')!.textContent).toBe('Level 2Sunset Dunes');
  expect(screen.queryByRole('timer')).toBeNull();
  expect(game.resume).toHaveBeenCalledTimes(1);
  pass(1800);
  expect(screen.getByText('Tap or press a key to launch')).toBeTruthy();
});

describe('loading screen', () => {
  const flush = () => act(async () => { await new Promise(resolve => setImmediate(resolve)); });
  const progress = () => Number(screen.getByRole('progressbar').getAttribute('aria-valuenow'));

  it('stays until loading has really finished, however long that takes', async () => {
    let finishFonts!: () => void;
    const fonts = new Promise<void>(resolve => { finishFonts = resolve; });
    Object.defineProperty(document, 'fonts', { configurable: true, value: { load: () => fonts } });
    try {
      useFakeTimeouts();
      render(<App />);
      await vi.waitFor(async () => { await flush(); expect(progress()).toBe(80); });
      pass(3000);
      await flush();
      expect(progress()).toBe(80);
      expect(screen.queryByRole('button', { name: /Play game/ })).toBeNull();
      finishFonts();
      await flush();
      await flush();
      expect(button(/Play game/)).toBeTruthy();
    } finally {
      Reflect.deleteProperty(document, 'fonts');
    }
  });

  it('adds no more than 1.5 seconds when everything is ready', async () => {
    useFakeTimeouts();
    render(<App />);
    await vi.waitFor(async () => { await flush(); expect(progress()).toBe(100); });
    pass(1500);
    expect(button(/Play game/)).toBeTruthy();
  });
});

it('shows a bar with its symbol for every running power-up', async () => {
  await openMenu();
  await play();
  const bars = () => [...document.querySelectorAll('.hud-timer')];
  const start = (kind: 'wide' | 'slow' | 'fire' | 'laser' | 'small', durationMs: number) => act(() => { callbacks().onTimedPowerUp?.(kind, durationMs); });
  expect(bars()).toHaveLength(0);
  start('fire', 6_000);
  start('laser', 8_000);
  start('wide', 10_000);
  start('slow', 8_000);
  start('small', 5_000);
  expect(bars().map(bar => bar.textContent)).toEqual(['Fire', 'Laser', 'Wide', 'Slow', 'Small']);
  expect(new Set(bars().map(bar => bar.querySelector('.icon')?.innerHTML)).size).toBe(5);
  // A second catch starts the bar again from full.
  const fill = bars()[0].querySelector('.timer-fill');
  start('fire', 6_000);
  expect(bars()[0].querySelector('.timer-fill')).not.toBe(fill);
  start('fire', 0);
  expect(bars().map(bar => bar.textContent)).toEqual(['Laser', 'Wide', 'Slow', 'Small']);
});
