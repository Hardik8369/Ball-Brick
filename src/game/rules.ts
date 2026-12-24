/** Game rules shared by the scene and the score API, so that score checks always match the game. */
export type Difficulty = 'casual' | 'standard' | 'expert';

export const COLUMNS = 7;
export const FINAL_LEVEL = 5;

export const DIFFICULTY_SETTINGS: Record<Difficulty, { lives: number; paddleScale: number; speed: number; speedPerLevel: number; extraRows: number; bossHealth: number }> = {
  casual: { lives: 4, paddleScale: 1.12, speed: 0.112, speedPerLevel: 0.01, extraRows: -1, bossHealth: 9 },
  standard: { lives: 3, paddleScale: 1, speed: 0.132, speedPerLevel: 0.012, extraRows: 0, bossHealth: 12 },
  expert: { lives: 2, paddleScale: 0.9, speed: 0.15, speedPerLevel: 0.014, extraRows: 1, bossHealth: 15 },
};

export interface BossSettings {
  /** Its top speed in the first stage. Both speeds are per frame of a 60 Hz screen, like every speed in the game. */
  speed: number;
  /** Frames between two attacks in the first stage. */
  attackEvery: number;
  attackSpeed: number;
  /** How many attacks fall together in the last stage. */
  lastStageAttacks: 1 | 2;
}

export const BOSS_SETTINGS: Record<Difficulty, BossSettings> = {
  casual: { speed: 0.012, attackEvery: 480, attackSpeed: 0.04, lastStageAttacks: 1 },
  standard: { speed: 0.017, attackEvery: 360, attackSpeed: 0.05, lastStageAttacks: 1 },
  expert: { speed: 0.022, attackEvery: 270, attackSpeed: 0.062, lastStageAttacks: 2 },
};

export const POINTS = { damage: 50, brick: 100, lifeBonus: 250, level: 500 };

export function rowsForLevel(difficulty: Difficulty, level: number): number {
  return Math.max(3, Math.min(7, 4 + level + DIFFICULTY_SETTINGS[difficulty].extraRows));
}

export function isArmoredBrick(difficulty: Difficulty, index: number): boolean {
  return difficulty === 'expert' && index % 5 === 0;
}

/** A perfect campaign in which every brick also drops a life bonus. */
function perfectScore(difficulty: Difficulty): number {
  const perBrick = POINTS.brick + POINTS.lifeBonus;
  let total = perBrick + (DIFFICULTY_SETTINGS[difficulty].bossHealth - 1) * POINTS.damage;
  for (let level = 1; level <= FINAL_LEVEL; level += 1) {
    const bricks = rowsForLevel(difficulty, level) * COLUMNS;
    total += POINTS.level + bricks * perBrick;
    for (let index = 0; index < bricks; index += 1) {
      if (isArmoredBrick(difficulty, index)) total += POINTS.damage;
    }
  }
  return total;
}

export const MAX_SCORE = Math.max(perfectScore('casual'), perfectScore('standard'), perfectScore('expert'));

// Simulated play peaks near 5,000 points in one second, but always stays below 1,000 per second overall. This leaves a wide margin.
const BURST_POINTS = 5_000;
const POINTS_PER_SECOND = 1_000;

/** Whether the game could have produced this score within the given time. */
export function isPossibleScore(score: number, elapsedMs: number): boolean {
  return Number.isSafeInteger(score) && score >= 0 && score <= MAX_SCORE && score % POINTS.damage === 0 &&
    score <= BURST_POINTS + POINTS_PER_SECOND * (elapsedMs / 1000);
}
