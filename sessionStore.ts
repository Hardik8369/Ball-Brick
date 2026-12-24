import { randomUUID } from 'node:crypto';
import type { SessionResult } from './src/types.js';

const MINUTE = 60_000;
/** Open games check in every five minutes, even when paused, so a silent day means the page is gone. */
const ACTIVE_EXPIRY_MS = 24 * 60 * MINUTE;
/** Finished sessions stay briefly, so a repeated finish request still gets a clear answer. */
const FINISHED_EXPIRY_MS = 10 * MINUTE;
const CLEANUP_INTERVAL_MS = 10 * MINUTE;

export interface GameSession {
  id: string;
  name: string;
  score: number;
  state: 'active' | 'finished';
  startedAt: string;
  /** Monotonic times, unaffected by system clock changes. */
  startedAtMs: number;
  lastSeenMs: number;
  finishedAt: string | null;
  result: SessionResult | null;
}

/** Holds game sessions in memory and removes the ones that are no longer in use. */
export class SessionStore {
  private readonly sessions = new Map<string, GameSession>();
  private readonly cleanupTimer = setInterval(() => this.removeExpired(), CLEANUP_INTERVAL_MS);

  constructor() {
    this.cleanupTimer.unref();
  }

  get size(): number {
    return this.sessions.size;
  }

  create(name: string): GameSession {
    const now = performance.now();
    const session: GameSession = {
      id: randomUUID(),
      name,
      score: 0,
      state: 'active',
      startedAt: new Date().toISOString(),
      startedAtMs: now,
      lastSeenMs: now,
      finishedAt: null,
      result: null,
    };
    this.sessions.set(session.id, session);
    return session;
  }

  /** Finds a session and records that its game is still in contact. */
  get(id: string): GameSession | undefined {
    const session = this.sessions.get(id);
    if (session) session.lastSeenMs = performance.now();
    return session;
  }

  close(): void {
    clearInterval(this.cleanupTimer);
  }

  private removeExpired(): void {
    const now = performance.now();
    for (const [id, session] of this.sessions) {
      const expiry = session.state === 'finished' ? FINISHED_EXPIRY_MS : ACTIVE_EXPIRY_MS;
      if (now - session.lastSeenMs >= expiry) this.sessions.delete(id);
    }
  }
}
