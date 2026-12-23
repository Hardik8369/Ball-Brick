// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import type { ArcadeCallbacks } from '../src/game/ArcadeScene';

const game = vi.hoisted(() => ({ callbacks: null as unknown }));
const callbacks = () => game.callbacks as ArcadeCallbacks;

vi.mock('../src/game/ArcadeScene', () => ({
  ArcadeScene: class {
    constructor(_host: HTMLElement, sceneCallbacks: unknown) { game.callbacks = sceneCallbacks; }
    start() { callbacks().onScoreChange(0); }
    pause() {}
    resume() {}
    hide() {}
    dispose() {}
    setTouchDirection() {}
  },
}));

type Reply = { status: number; body: unknown };
interface ApiCall { method: string; path: string; body: { score?: number; result?: string } }
let calls: ApiCall[];
let sessionCount: number;
/** Lets a test delay or replace the reply to one request. */
let intercept: (call: ApiCall) => Promise<Reply> | undefined;

const finishes = () => calls.filter(call => call.path.endsWith('/finish'));

function deferredReply() {
  let release!: () => void;
  const reply = new Promise<Reply>(resolve => { release = () => resolve({ status: 200, body: {} }); });
  return { reply, release };
}

beforeEach(async () => {
  calls = [];
  sessionCount = 0;
  intercept = () => undefined;
  localStorage.clear();
  localStorage.setItem('ball-brick.player-profile.v1', JSON.stringify({ name: 'Tester', age: 30 }));
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const call: ApiCall = { method: init.method ?? 'GET', path: url, body: JSON.parse(String(init.body ?? '{}')) };
    calls.push(call);
    let reply = await intercept(call);
    if (!reply && call.path === '/api/scores') reply = { status: 200, body: { scores: [] } };
    if (!reply && call.path === '/api/sessions') reply = { status: 201, body: { id: `session-${sessionCount += 1}` } };
    reply ??= { status: 200, body: {} };
    return new Response(JSON.stringify(reply.body), { status: reply.status });
  });

  vi.useFakeTimers();
  render(<App />);
  act(() => { vi.advanceTimersByTime(1500); });
  vi.useRealTimers();
  await screen.findByRole('button', { name: /Play game/ });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function play() {
  fireEvent.click(screen.getByRole('button', { name: /Play game/ }));
  await screen.findByRole('button', { name: 'Pause game' });
}
const scorePoints = (score: number) => act(async () => { callbacks().onScoreChange(score); });
const endGame = () => act(async () => { callbacks().onGameOver('lost'); });
const quit = () => fireEvent.click(screen.getByRole('button', { name: 'Quit to menu' }));

it('saves the old score when a new game starts before its updates have synced', async () => {
  const slowUpdate = deferredReply();
  intercept = call => (call.path === '/api/sessions/session-1/score' ? slowUpdate.reply : undefined);
  await play();
  await scorePoints(700);
  quit();
  await play();
  slowUpdate.release();
  await waitFor(() => expect(finishes()).toHaveLength(1));
  expect(finishes()[0]).toMatchObject({ path: '/api/sessions/session-1/finish', body: { score: 700 } });
});

it('saves the new game when the old save finishes after a quick restart', async () => {
  const slowFinish = deferredReply();
  intercept = call => (call.path === '/api/sessions/session-1/finish' ? slowFinish.reply : undefined);
  await play();
  await scorePoints(700);
  quit();
  await play();
  await act(async () => { slowFinish.release(); await new Promise(resolve => setTimeout(resolve, 20)); });
  await scorePoints(300);
  quit();
  await waitFor(() => expect(finishes()).toHaveLength(2));
  expect(finishes().map(call => [call.path, call.body.score])).toEqual([
    ['/api/sessions/session-1/finish', 700],
    ['/api/sessions/session-2/finish', 300],
  ]);
});

it('shows an error in the result dialog when the save fails', async () => {
  intercept = call => (call.path.endsWith('/finish') ? Promise.resolve({ status: 500, body: { error: 'Disk full' } }) : undefined);
  await play();
  await endGame();
  const dialog = await screen.findByRole('dialog');
  await waitFor(() => expect(dialog.textContent).toMatch(/could not be saved/i));
  expect(dialog.textContent).not.toMatch(/has been saved/i);
});

it('shows an error when saving fails after quitting', async () => {
  intercept = call => (call.path.endsWith('/finish') ? Promise.reject(new Error('offline')) : undefined);
  await play();
  quit();
  await waitFor(() => expect(finishes()).toHaveLength(1));
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
  expect(document.querySelector('.toast')?.textContent).toMatch(/could not save/i);
});

it('keeps the result dialog open when the player taps outside it', async () => {
  await play();
  await endGame();
  await screen.findByRole('dialog');
  fireEvent.mouseDown(document.querySelector('.dialog-backdrop')!);
  expect(screen.queryByRole('dialog')).not.toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Main menu' }));
  await screen.findByRole('button', { name: /Play game/ });
});

it('offers player details from the menu but not while paused', async () => {
  fireEvent.click(screen.getByRole('button', { name: /Options/ }));
  expect(screen.queryByRole('button', { name: 'Change player details' })).not.toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Done' }));
  await play();
  fireEvent.click(screen.getByRole('button', { name: 'Pause game' }));
  fireEvent.click(screen.getByRole('button', { name: /Sound & options/ }));
  expect(screen.queryByRole('button', { name: 'Done' })).not.toBeNull();
  expect(screen.queryByRole('button', { name: 'Change player details' })).toBeNull();
});
