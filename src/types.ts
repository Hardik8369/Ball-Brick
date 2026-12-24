export type SessionResult = 'won' | 'lost' | 'abandoned';

export interface HighScore {
  name: string;
  score: number;
  result: SessionResult;
  playedAt: string;
}

export interface GameSession {
  id: string;
  name: string;
  score: number;
  startedAt: string;
}

export type GameScreen = 'loading' | 'profile' | 'menu' | 'starting' | 'playing' | 'paused' | 'resuming' | 'levelup' | 'over';

export interface PlayerProfile {
  name: string;
  age: number;
}
