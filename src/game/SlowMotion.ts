/** How long the effect lasts in real time, in frames of a 60 Hz screen. */
const LENGTH = 54;
const SLOWEST = 0.2;
/** The part at the end in which the game picks up speed again. */
const RECOVERY = 20;

export const SLOW_MOTION_MS = LENGTH * 1000 / 60;

/**
 * Spreads the game's normal steps over more drawn frames. The steps themselves stay exactly the same,
 * so the ball flies the same path as it would without the effect.
 */
export class SlowMotion {
  private left = 0;
  private progress = 0;

  get active(): boolean {
    return this.left > 0;
  }

  /** How far the picture is between the last two steps, from 0 to 1. */
  get between(): number {
    return this.active ? this.progress : 1;
  }

  /** How fast time passes at the moment. */
  get rate(): number {
    return this.active ? SLOWEST + (1 - SLOWEST) * Math.max(0, 1 - this.left / RECOVERY) : 1;
  }

  start(): void {
    this.left = LENGTH;
    this.progress = 0;
  }

  stop(): void {
    this.left = 0;
  }

  /** Moves on by one drawn frame, and tells whether the game takes a step in it. */
  advance(delta: number): boolean {
    if (!this.active) return true;
    this.progress += delta * this.rate;
    this.left -= delta;
    if (!this.active) return true;
    if (this.progress < 1) return false;
    this.progress %= 1;
    return true;
  }
}
