import type { GameSession, HighScore, SessionResult } from './types';

const API_BASE = '/api';

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      Accept: 'application/json',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...init.headers,
    },
  });
  const body = (await response.json().catch(() => ({}))) as { error?: string } & T;
  if (!response.ok) throw new Error(body.error || `Server returned ${response.status}`);
  return body;
}

export function getHighScores(): Promise<{ scores: HighScore[] }> {
  return request('/scores');
}

export function createSession(name = 'Player'): Promise<GameSession> {
  return request('/sessions', {
    method: 'POST',
    body: JSON.stringify({ name }),
  });
}

export function updateSessionScore(id: string, score: number): Promise<{ id: string; score: number }> {
  return request(`/sessions/${encodeURIComponent(id)}/score`, {
    method: 'PATCH',
    body: JSON.stringify({ score }),
  });
}

export function finishSession(
  id: string,
  score: number,
  result: SessionResult,
): Promise<{ id: string; score: number; result: SessionResult; finishedAt: string }> {
  return request(`/sessions/${encodeURIComponent(id)}/finish`, {
    method: 'POST',
    body: JSON.stringify({ score, result }),
  });
}
