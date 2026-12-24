// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, Server, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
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
const quit = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Quit to menu' }));
  fireEvent.click(screen.getByRole('button', { name: 'Yes, quit' }));
};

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

it('keeps the session alive while playing and while paused, and stops after quitting', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  const checkIns = () => calls.filter(call => call.method === 'PATCH' && call.path === '/api/sessions/session-1/score');
  const passFiveMinutes = () => act(async () => { vi.advanceTimersByTime(5 * 60_000); });
  await play();
  await scorePoints(700);
  await waitFor(() => expect(checkIns().at(-1)?.body.score).toBe(700));
  calls = [];
  await passFiveMinutes();
  expect(checkIns()).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Pause game' }));
  await passFiveMinutes();
  await passFiveMinutes();
  expect(checkIns()).toHaveLength(3);
  expect(checkIns().at(-1)?.body.score).toBe(700);
  fireEvent.click(screen.getByRole('button', { name: 'Resume game' }));
  quit();
  await waitFor(() => expect(finishes()).toHaveLength(1));
  await passFiveMinutes();
  expect(checkIns()).toHaveLength(3);
});

const toast = () => document.querySelector('.toast')?.textContent;

describe.each([
  {
    problem: 'the session expired',
    reply: () => Promise.resolve({ status: 404, body: { error: 'Game session not found.' } }),
    expected: /session expired.*could not be saved/i,
    unexpected: /server is running/i,
  },
  {
    problem: 'the server cannot be reached',
    reply: () => Promise.reject<Reply>(new TypeError('Failed to fetch')),
    expected: /check that the game server is running/i,
    unexpected: /expired/i,
  },
])('when $problem', ({ reply, expected, unexpected }) => {
  // Each test fails only one kind of request, so a message left over from another cannot pass for the right one.
  const failOnly = (ending: string) => { intercept = call => (call.path.endsWith(ending) ? reply() : undefined); };

  it('explains it while scoring', async () => {
    failOnly('/score');
    await play();
    await scorePoints(700);
    await waitFor(() => expect(toast()).toMatch(expected));
    expect(toast()).not.toMatch(unexpected);
  });

  it('explains it after quitting', async () => {
    failOnly('/finish');
    await play();
    quit();
    await waitFor(() => expect(toast()).toMatch(expected));
    expect(toast()).not.toMatch(unexpected);
  });

  it('explains it at game over', async () => {
    failOnly('/finish');
    await play();
    await endGame();
    const dialog = await screen.findByRole('dialog');
    await waitFor(() => expect(dialog.textContent).toMatch(expected));
    expect(dialog.textContent).not.toMatch(unexpected);
  });
});

describe('with the real server and a fake clock', () => {
  const realFetch = globalThis.fetch;
  const MINUTE = 60_000;
  let folder: string;
  let pending: Promise<unknown>[];
  let checkInsReachServer: boolean;

  const settle = () => act(async () => {
    // Replies can trigger further requests, so wait until none are left.
    while (pending.length) await Promise.allSettled(pending.splice(0));
  });
  const savedScores = () => JSON.parse(readFileSync(path.join(folder, 'data', 'scores.json'), 'utf8')) as unknown;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance', 'Date'] });
    folder = mkdtempSync(path.join(tmpdir(), 'ball-brick-app-test-'));
    pending = [];
    checkInsReachServer = true;

    const port = await new Promise<number>((resolve, reject) => {
      const probe = createServer().once('error', reject).listen(0, () => {
        const { port: free } = probe.address() as AddressInfo;
        probe.close(() => resolve(free));
      });
    });

    // The server starts on import and reads its port and folder at that moment.
    vi.resetModules();
    vi.stubEnv('PORT', String(port));
    const cwd = vi.spyOn(process, 'cwd').mockReturnValue(folder);
    const listen = vi.spyOn(Server.prototype, 'listen');
    await import('../server');
    const server = listen.mock.contexts[0] as Server;
    cwd.mockRestore();
    listen.mockRestore();
    vi.unstubAllEnvs();
    onTestFinished(async () => {
      await new Promise(resolve => {
        server.close(resolve);
        (server as Server & { closeAllConnections(): void }).closeAllConnections();
      });
      rmSync(folder, { recursive: true, force: true });
    });
    if (!server.listening) await new Promise(resolve => server.once('listening', resolve));

    vi.stubGlobal('fetch', (url: string, init: RequestInit = {}) => {
      if (init.method === 'PATCH' && !checkInsReachServer) return Promise.reject(new TypeError('Failed to fetch'));
      const reply = realFetch(`http://127.0.0.1:${port}${url}`, init);
      pending.push(reply.then(response => response.clone().text()));
      return reply;
    });
  });

  async function pauseFor25Hours() {
    fireEvent.click(screen.getByRole('button', { name: 'Pause game' }));
    for (let elapsed = 0; elapsed < 25 * 60; elapsed += 5) {
      act(() => { vi.advanceTimersByTime(5 * MINUTE); });
      await settle();
    }
    fireEvent.click(screen.getByRole('button', { name: 'Resume game' }));
  }

  it('saves the exact final score after a pause of more than a day', async () => {
    await play();
    await scorePoints(700);
    await settle();
    await pauseFor25Hours();
    await scorePoints(1250);
    await endGame();
    await settle();
    const dialog = await screen.findByRole('dialog');
    await waitFor(() => expect(dialog.textContent).toMatch(/has been saved/i));
    const entry = { name: 'Tester', score: 1250, result: 'lost' };
    expect(savedScores()).toEqual([expect.objectContaining(entry)]);
    expect(await (await fetch('/api/scores')).json()).toEqual({ scores: [expect.objectContaining(entry)] });
  }, 30_000);

  it('says the session expired when no check-in reached the server for more than a day', async () => {
    await play();
    await scorePoints(700);
    await settle();
    checkInsReachServer = false;
    await pauseFor25Hours();
    checkInsReachServer = true;
    await scorePoints(1250);
    await settle();
    await waitFor(() => expect(toast()).toMatch(/session expired/i));
    await endGame();
    await settle();
    const dialog = await screen.findByRole('dialog');
    await waitFor(() => expect(dialog.textContent).toMatch(/session expired/i));
    expect(await (await fetch('/api/scores')).json()).toEqual({ scores: [] });
  }, 30_000);
});
