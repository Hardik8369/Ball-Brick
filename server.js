const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_ROOT = path.join(__dirname, 'Ball_Brick');
const DATA_DIR = path.join(__dirname, 'data');
const SCORES_FILE = path.join(DATA_DIR, 'scores.json');
const MAX_BODY_BYTES = 16 * 1024;
const sessions = new Map();
const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon'
};

function readScores() {
  try {
    const parsed = JSON.parse(fs.readFileSync(SCORES_FILE, 'utf8'));
    return Array.isArray(parsed) ? parsed.slice(0, 100) : [];
  } catch (error) {
    if (error.code !== 'ENOENT') console.error('Could not read score file:', error.message);
    return [];
  }
}

let highScores = readScores();

function writeScores() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const temporaryFile = `${SCORES_FILE}.tmp`;
  fs.writeFileSync(temporaryFile, JSON.stringify(highScores, null, 2), 'utf8');
  fs.renameSync(temporaryFile, SCORES_FILE);
}

function sendJson(response, statusCode, body) {
  response.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  response.end(JSON.stringify(body));
}

function readJson(request) {
  return new Promise((resolve, reject) => {
    let body = '';
    request.on('data', chunk => {
      body += chunk;
      if (Buffer.byteLength(body) > MAX_BODY_BYTES) {
        reject(Object.assign(new Error('Request body is too large.'), { statusCode: 413 }));
        request.destroy();
      }
    });
    request.on('end', () => {
      if (!body) return resolve({});
      try { resolve(JSON.parse(body)); }
      catch { reject(Object.assign(new Error('Request body must be valid JSON.'), { statusCode: 400 })); }
    });
    request.on('error', reject);
  });
}

function normalizeScore(value) {
  if (!Number.isSafeInteger(value) || value < 0 || value > 1000000000) return null;
  return value;
}

function recordHighScore(session) {
  highScores.push({
    name: session.name,
    score: session.score,
    result: session.result,
    playedAt: session.finishedAt
  });
  highScores.sort((a, b) => b.score - a.score || new Date(b.playedAt) - new Date(a.playedAt));
  highScores = highScores.slice(0, 100);
  writeScores();
}

async function handleApi(request, response, url) {
  const { pathname } = url;
  if (request.method === 'GET' && pathname === '/api/health') {
    return sendJson(response, 200, { ok: true, service: 'ball-brick-api' });
  }
  if (request.method === 'GET' && pathname === '/api/scores') {
    return sendJson(response, 200, { scores: highScores.slice(0, 10) });
  }
  if (request.method === 'POST' && pathname === '/api/sessions') {
    const input = await readJson(request);
    const rawName = typeof input.name === 'string' ? input.name : 'Player';
    const name = rawName.trim().replace(/[<>\x00-\x1f]/g, '').slice(0, 20) || 'Player';
    const session = {
      id: randomUUID(),
      name,
      score: 0,
      state: 'active',
      startedAt: new Date().toISOString(),
      finishedAt: null,
      result: null
    };
    sessions.set(session.id, session);
    return sendJson(response, 201, { id: session.id, name: session.name, score: 0, startedAt: session.startedAt });
  }

  const scoreMatch = pathname.match(/^\/api\/sessions\/([a-f0-9-]+)\/score$/i);
  const finishMatch = pathname.match(/^\/api\/sessions\/([a-f0-9-]+)\/finish$/i);
  const sessionId = scoreMatch?.[1] || finishMatch?.[1];
  if (!sessionId) return sendJson(response, 404, { error: 'API route not found.' });
  const session = sessions.get(sessionId);
  if (!session) return sendJson(response, 404, { error: 'Game session not found.' });
  if (session.state !== 'active') return sendJson(response, 409, { error: 'This game session has already finished.' });

  if (request.method === 'PATCH' && scoreMatch) {
    const input = await readJson(request);
    const nextScore = normalizeScore(input.score);
    if (nextScore === null) return sendJson(response, 400, { error: 'Score must be a non-negative whole number.' });
    session.score = Math.max(session.score, nextScore);
    return sendJson(response, 200, { id: session.id, score: session.score });
  }

  if (request.method === 'POST' && finishMatch) {
    const input = await readJson(request);
    const finalScore = normalizeScore(input.score);
    if (finalScore === null) return sendJson(response, 400, { error: 'Score must be a non-negative whole number.' });
    const result = ['won', 'lost', 'abandoned'].includes(input.result) ? input.result : 'abandoned';
    session.score = Math.max(session.score, finalScore);
    session.state = 'finished';
    session.result = result;
    session.finishedAt = new Date().toISOString();
    recordHighScore(session);
    return sendJson(response, 200, { id: session.id, score: session.score, result: session.result, finishedAt: session.finishedAt });
  }

  return sendJson(response, 405, { error: 'Method not allowed.' });
}

function serveStatic(request, response, url) {
  let decodedPath;
  try { decodedPath = decodeURIComponent(url.pathname); }
  catch { return sendJson(response, 400, { error: 'Invalid URL path.' }); }
  if (decodedPath.includes('\0')) return sendJson(response, 400, { error: 'Invalid URL path.' });
  if (decodedPath === '/') decodedPath = '/index.html';
  const filePath = path.resolve(PUBLIC_ROOT, `.${decodedPath}`);
  if (!filePath.startsWith(`${PUBLIC_ROOT}${path.sep}`) && filePath !== path.join(PUBLIC_ROOT, 'index.html')) {
    return sendJson(response, 403, { error: 'Forbidden.' });
  }
  fs.stat(filePath, (error, stat) => {
    if (error || !stat.isFile()) return sendJson(response, 404, { error: 'File not found.' });
    const contentType = mimeTypes[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
    response.writeHead(200, { 'Content-Type': contentType, 'X-Content-Type-Options': 'nosniff' });
    if (request.method === 'HEAD') return response.end();
    fs.createReadStream(filePath).pipe(response);
  });
}

const server = http.createServer(async (request, response) => {
  let url;
  try { url = new URL(request.url, `http://${request.headers.host || 'localhost'}`); }
  catch { return sendJson(response, 400, { error: 'Invalid request URL.' }); }
  if (url.pathname.startsWith('/api/')) {
    try { await handleApi(request, response, url); }
    catch (error) {
      if (!response.headersSent) sendJson(response, error.statusCode || 500, { error: error.statusCode ? error.message : 'Internal server error.' });
      if (!error.statusCode) console.error(error);
    }
    return;
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return sendJson(response, 405, { error: 'Method not allowed.' });
  }
  serveStatic(request, response, url);
});

server.listen(PORT, () => {
  console.log(`Ball & Brick is running at http://localhost:${PORT}`);
  console.log('Press Ctrl+C to stop the server.');
});
