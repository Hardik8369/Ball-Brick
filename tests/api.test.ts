import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

let server: ChildProcess;
let base: string;
/** The server runs in a temporary folder, so tests never touch the real data/scores.json. */
let folder: string;

const freePort = () => new Promise<number>((resolve, reject) => {
  const probe = createServer().once('error', reject).listen(0, () => {
    const { port } = probe.address() as AddressInfo;
    probe.close(() => resolve(port));
  });
});

const send = (method: string, route: string, body: unknown) =>
  fetch(base + route, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

async function newSession(name = 'Tester'): Promise<string> {
  const response = await send('POST', '/api/sessions', { name });
  expect(response.status).toBe(201);
  return (await response.json() as { id: string }).id;
}

const savedScores = () => {
  try {
    return JSON.parse(readFileSync(path.join(folder, 'data', 'scores.json'), 'utf8')) as { name: string; score: number }[];
  } catch {
    return [];
  }
};

beforeAll(async () => {
  folder = mkdtempSync(path.join(tmpdir(), 'ball-brick-test-'));
  mkdirSync(path.join(folder, 'dist', 'assets'), { recursive: true });
  writeFileSync(path.join(folder, 'dist', 'index.html'), '<!doctype html><title>Test page</title>');
  writeFileSync(path.join(folder, 'dist', 'assets', 'app.js'), 'export {};');
  mkdirSync(path.join(folder, 'dist', 'images'));
  writeFileSync(path.join(folder, 'dist', 'images', 'photo.jpg'), 'first photo');
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  const tsx = pathToFileURL(createRequire(import.meta.url).resolve('tsx')).href;
  server = spawn(process.execPath, ['--import', tsx, path.resolve('server.ts')], {
    cwd: folder,
    env: { ...process.env, PORT: String(port) },
    stdio: 'ignore',
  });
  await vi.waitFor(async () => { expect((await fetch(`${base}/api/health`)).status).toBe(200); }, { timeout: 15_000, interval: 100 });
});

afterAll(async () => {
  if (server && server.exitCode === null) {
    const exited = new Promise(resolve => server.once('exit', resolve));
    server.kill();
    await exited;
  }
  if (folder) rmSync(folder, { recursive: true, force: true });
});

describe('scores', () => {
  it('saves a valid score', async () => {
    const id = await newSession('Winner');
    expect((await send('PATCH', `/api/sessions/${id}/score`, { score: 300 })).status).toBe(200);
    const finish = await send('POST', `/api/sessions/${id}/finish`, { score: 450, result: 'lost' });
    expect(finish.status).toBe(200);
    expect(await finish.json()).toMatchObject({ score: 450, result: 'lost' });
    expect(savedScores()).toContainEqual(expect.objectContaining({ name: 'Winner', score: 450 }));
    const board = await (await fetch(`${base}/api/scores`)).json();
    expect(board).toMatchObject({ scores: [{ name: 'Winner', score: 450 }] });
  });

  it.each([
    ['negative', -50],
    ['fractional', 100.5],
    ['text', '500'],
    ['not reachable with the points in the game', 1234],
    ['higher than a perfect campaign', 999_999_950],
    ['too high for a game that just started', 20_000],
  ])('rejects a score that is %s', async (_name, score) => {
    const id = await newSession('Cheater');
    expect((await send('PATCH', `/api/sessions/${id}/score`, { score })).status).toBe(400);
    expect((await send('POST', `/api/sessions/${id}/finish`, { score, result: 'won' })).status).toBe(400);
    expect(savedScores().some(entry => entry.name === 'Cheater')).toBe(false);
  });
});

describe('JSON bodies', () => {
  it.each([['null', null], ['an array', []], ['a string', 'hello']])('returns 400 for %s', async (_name, body) => {
    expect((await send('POST', '/api/sessions', body)).status).toBe(400);
    const id = await newSession();
    expect((await send('PATCH', `/api/sessions/${id}/score`, body)).status).toBe(400);
    expect((await send('POST', `/api/sessions/${id}/finish`, body)).status).toBe(400);
  });
});

describe('static files', () => {
  it.each(['/assets/missing.js', '/images/missing.jpg'])('returns 404 for missing asset %s', async route => {
    expect((await fetch(base + route)).status).toBe(404);
  });

  it('still serves the page and existing assets', async () => {
    const page = await fetch(`${base}/`);
    expect(page.status).toBe(200);
    expect(await page.text()).toContain('Test page');
    const asset = await fetch(`${base}/assets/app.js`);
    expect(asset.status).toBe(200);
    expect(asset.headers.get('content-type')).toContain('javascript');
  });

  const maxAge = (response: Response) => Number(/max-age=(\d+)/.exec(response.headers.get('cache-control') ?? '')?.[1]);

  it('caches images for minutes, so a replaced image shows up', async () => {
    const image = await fetch(`${base}/images/photo.jpg`);
    expect(maxAge(image)).toBeLessThanOrEqual(300);
    expect(image.headers.get('cache-control')).not.toContain('immutable');
    writeFileSync(path.join(folder, 'dist', 'images', 'photo.jpg'), 'second photo');
    expect(await (await fetch(`${base}/images/photo.jpg`)).text()).toBe('second photo');
  });

  it('still caches versioned build assets for a year', async () => {
    const asset = await fetch(`${base}/assets/app.js`);
    expect(maxAge(asset)).toBe(31_536_000);
    expect(asset.headers.get('cache-control')).toContain('immutable');
  });
});
