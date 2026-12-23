import { randomUUID } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import path from 'node:path';
import { isPossibleScore } from './src/game/rules.js';
import type { HighScore, SessionResult } from './src/types.js';

interface GameSession {
  id: string;
  name: string;
  score: number;
  state: 'active' | 'finished';
  startedAt: string;
  /** Monotonic start time, unaffected by system clock changes. */
  startedAtMs: number;
  finishedAt: string | null;
  result: SessionResult | null;
}

interface ApiError extends Error {
  statusCode?: number;
}

interface JsonBody {
  name?: unknown;
  score?: unknown;
  result?: unknown;
}

const PORT = Number(process.env.PORT) || 3000;
const PROJECT_ROOT = process.cwd();
const STATIC_ROOT = path.join(PROJECT_ROOT, 'dist');
const DATA_DIR = path.join(PROJECT_ROOT, 'data');
const SCORES_FILE = path.join(DATA_DIR, 'scores.json');
const MAX_BODY_BYTES = 16 * 1024;
const sessions = new Map<string, GameSession>();
const mimeTypes: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function readScores(): HighScore[] {
  try {
    const parsed: unknown = JSON.parse(readFileSync(SCORES_FILE, 'utf8'));
    return Array.isArray(parsed) ? (parsed as HighScore[]).slice(0, 100) : [];
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      console.error('Could not read score file:', error);
    }
    return [];
  }
}

let highScores = readScores();

function writeScores(): void {
  mkdirSync(DATA_DIR, { recursive: true });
  const temporaryFile = `${SCORES_FILE}.tmp`;
  writeFileSync(temporaryFile, JSON.stringify(highScores, null, 2), 'utf8');
  renameSync(temporaryFile, SCORES_FILE);
}

function sendJson(response: ServerResponse, statusCode: number, body: unknown): void {
  response.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  response.end(JSON.stringify(body));
}

function readJson(request: IncomingMessage): Promise<JsonBody> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    request.on('data', (chunk: Buffer | string) => {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += buffer.length;
      if (size > MAX_BODY_BYTES) {
        const error: ApiError = Object.assign(new Error('Request body is too large.'), { statusCode: 413 });
        reject(error);
        request.destroy();
        return;
      }
      chunks.push(buffer);
    });
    request.on('end', () => {
      if (size === 0) return resolve({});
      let body: unknown;
      try {
        body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      } catch {
        const error: ApiError = Object.assign(new Error('Request body must be valid JSON.'), { statusCode: 400 });
        reject(error);
        return;
      }
      if (typeof body !== 'object' || body === null || Array.isArray(body)) {
        const error: ApiError = Object.assign(new Error('Request body must be a JSON object.'), { statusCode: 400 });
        reject(error);
        return;
      }
      resolve(body);
    });
    request.on('error', reject);
  });
}

function validateScore(value: unknown, session: GameSession): number | null {
  if (typeof value !== 'number' || !isPossibleScore(value, performance.now() - session.startedAtMs)) return null;
  return value;
}

function recordHighScore(session: GameSession): void {
  if (!session.result || !session.finishedAt) return;
  highScores.push({ name: session.name, score: session.score, result: session.result, playedAt: session.finishedAt });
  highScores.sort((first, second) => second.score - first.score || Date.parse(second.playedAt) - Date.parse(first.playedAt));
  highScores = highScores.slice(0, 100);
  writeScores();
}

async function handleApi(request: IncomingMessage, response: ServerResponse, url: URL): Promise<void> {
  const { pathname } = url;
  if (request.method === 'GET' && pathname === '/api/health') {
    sendJson(response, 200, { ok: true, service: 'ball-brick-api' });
    return;
  }
  if (request.method === 'GET' && pathname === '/api/scores') {
    sendJson(response, 200, { scores: highScores.slice(0, 1) });
    return;
  }
  if (request.method === 'POST' && pathname === '/api/sessions') {
    const input = await readJson(request);
    const rawName = typeof input.name === 'string' ? input.name : 'Player';
    const name = rawName.trim().replace(/[<>\x00-\x1f]/g, '').slice(0, 20) || 'Player';
    const session: GameSession = {
      id: randomUUID(),
      name,
      score: 0,
      state: 'active',
      startedAt: new Date().toISOString(),
      startedAtMs: performance.now(),
      finishedAt: null,
      result: null,
    };
    sessions.set(session.id, session);
    sendJson(response, 201, { id: session.id, name: session.name, score: 0, startedAt: session.startedAt });
    return;
  }

  const scoreMatch = pathname.match(/^\/api\/sessions\/([a-f0-9-]+)\/score$/i);
  const finishMatch = pathname.match(/^\/api\/sessions\/([a-f0-9-]+)\/finish$/i);
  const sessionId = scoreMatch?.[1] || finishMatch?.[1];
  if (!sessionId) {
    sendJson(response, 404, { error: 'API route not found.' });
    return;
  }
  const session = sessions.get(sessionId);
  if (!session) {
    sendJson(response, 404, { error: 'Game session not found.' });
    return;
  }
  if (session.state !== 'active') {
    sendJson(response, 409, { error: 'This game session has already finished.' });
    return;
  }

  if (request.method === 'PATCH' && scoreMatch) {
    const input = await readJson(request);
    const nextScore = validateScore(input.score, session);
    if (nextScore === null) {
      sendJson(response, 400, { error: 'This score is not possible for this game session.' });
      return;
    }
    session.score = Math.max(session.score, nextScore);
    sendJson(response, 200, { id: session.id, score: session.score });
    return;
  }

  if (request.method === 'POST' && finishMatch) {
    const input = await readJson(request);
    const finalScore = validateScore(input.score, session);
    if (finalScore === null) {
      sendJson(response, 400, { error: 'This score is not possible for this game session.' });
      return;
    }
    const result: SessionResult = input.result === 'won' || input.result === 'lost' || input.result === 'abandoned'
      ? input.result
      : 'abandoned';
    session.score = Math.max(session.score, finalScore);
    session.state = 'finished';
    session.result = result;
    session.finishedAt = new Date().toISOString();
    recordHighScore(session);
    sendJson(response, 200, { id: session.id, score: session.score, result: session.result, finishedAt: session.finishedAt });
    return;
  }

  sendJson(response, 405, { error: 'Method not allowed.' });
}

function serveStatic(request: IncomingMessage, response: ServerResponse, url: URL): void {
  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(url.pathname);
  } catch {
    sendJson(response, 400, { error: 'Invalid URL path.' });
    return;
  }
  if (decodedPath.includes('\0')) {
    sendJson(response, 400, { error: 'Invalid URL path.' });
    return;
  }
  const requestedPath = decodedPath === '/' ? '/index.html' : decodedPath;
  const filePath = path.resolve(STATIC_ROOT, `.${requestedPath}`);
  if (!filePath.startsWith(`${STATIC_ROOT}${path.sep}`)) {
    sendJson(response, 403, { error: 'Forbidden.' });
    return;
  }

  let finalPath = filePath;
  if (!existsSync(finalPath) || !statSync(finalPath).isFile()) {
    if (path.extname(requestedPath)) {
      sendJson(response, 404, { error: 'File not found.' });
      return;
    }
    finalPath = path.join(STATIC_ROOT, 'index.html');
  }
  if (!existsSync(finalPath)) {
    sendJson(response, 404, { error: 'Built frontend not found. Run npm run build first.' });
    return;
  }

  const contentType = mimeTypes[path.extname(finalPath).toLowerCase()] || 'application/octet-stream';
  response.writeHead(200, {
    'Content-Type': contentType,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': finalPath.endsWith('index.html') ? 'no-cache' : 'public, max-age=31536000, immutable',
  });
  if (request.method === 'HEAD') {
    response.end();
    return;
  }
  createReadStream(finalPath).pipe(response);
}

const server = createServer((request, response) => {
  let url: URL;
  try {
    url = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
  } catch {
    sendJson(response, 400, { error: 'Invalid request URL.' });
    return;
  }

  if (url.pathname.startsWith('/api/')) {
    void handleApi(request, response, url).catch((error: ApiError) => {
      if (!response.headersSent) sendJson(response, error.statusCode || 500, { error: error.statusCode ? error.message : 'Internal server error.' });
      if (!error.statusCode) console.error(error);
    });
    return;
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    sendJson(response, 405, { error: 'Method not allowed.' });
    return;
  }
  serveStatic(request, response, url);
});

server.on('error', error => {
  console.error(`Could not start the server on port ${PORT}:`, error.message);
  process.exitCode = 1;
});

server.listen(PORT, () => {
  console.log(`Ball & Brick is running at http://localhost:${PORT}`);
  console.log('Press Ctrl+C to stop the server.');
});
