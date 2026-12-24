import type { CSSProperties, Ref } from 'react';
import type { TimedPowerUp } from '../game/ArcadeScene';
import { Hearts } from './Hearts';
import { Icon } from './Icon';

const POWER_UPS = [
  { kind: 'fire', label: 'Fire', icon: 'fire' },
  { kind: 'laser', label: 'Laser', icon: 'laser' },
  { kind: 'wide', label: 'Wide', icon: 'wide' },
  { kind: 'slow', label: 'Slow', icon: 'slow' },
  { kind: 'small', label: 'Small', icon: 'small' },
] as const;

/** A running power-up. The id changes on every catch, which restarts its bar. */
export interface PowerUpTimer {
  id: number;
  durationMs: number;
}

interface GameHudProps {
  ref: Ref<HTMLElement>;
  level: number;
  levelName: string;
  score: number;
  lives: number;
  bricks: { remaining: number; total: number };
  boss: { current: number; maximum: number };
  timers: Partial<Record<TimedPowerUp, PowerUpTimer>>;
  /** Power-up bars only run down while the game does. */
  running: boolean;
  canPause: boolean;
  /** A panel is open on top. */
  covered: boolean;
  onPause: () => void;
  onQuit: () => void;
}

export function GameHud({ ref, level, levelName, score, lives, bricks, boss, timers, running, canPause, covered, onPause, onQuit }: GameHudProps) {
  const cleared = bricks.total > 0 ? 1 - bricks.remaining / bricks.total : 0;
  const bossShare = boss.maximum > 0 ? Math.max(0, boss.current / boss.maximum) : 0;
  return (
    <section className={`hud ${running ? '' : 'hud-waiting'}`} aria-label="Game status" inert={covered} ref={ref}>
      <button className="toy-button toy-coral toy-square hud-quit" aria-label="Quit to menu" onClick={onQuit}><Icon name="home" /></button>
      <div className="hud-panel">
        <div className="hud-level"><small>Level</small><strong>{level}<i>/5</i></strong></div>
        <div className="hud-score"><small>Score</small><strong>{score.toLocaleString('en-US')}</strong></div>
        <Hearts lives={lives} />
      </div>
      {/* The button keeps its place while a game is starting or paused, so the bar never shifts. */}
      {canPause
        ? <button className="toy-button toy-sunny toy-square hud-pause-button" aria-label="Pause game" onClick={onPause}><Icon name="pause" /></button>
        : <span className="hud-pause-button hud-pause-space" />}
      <div className="hud-strip">
        {boss.maximum > 0 ? (
          <div className="hud-bar hud-boss" role="img" aria-label={`Boss health ${boss.current} of ${boss.maximum}`}>
            <span style={{ transform: `scaleX(${bossShare})` }} />
            <b>Brick Boss {boss.current}/{boss.maximum}</b>
          </div>
        ) : (
          <div className="hud-bar" role="img" aria-label={`${bricks.remaining} bricks left`}>
            <span style={{ transform: `scaleX(${cleared})` }} />
            <b>{levelName}</b>
          </div>
        )}
        {POWER_UPS.map(({ kind, label, icon }) => {
          const timer = timers[kind];
          return timer && (
            <div className={`hud-bar hud-timer hud-timer-${kind}`} key={kind}>
              <span className="timer-fill" key={timer.id} style={{ '--duration': `${timer.durationMs}ms` } as CSSProperties} />
              <b><Icon name={icon} />{label}</b>
            </div>
          );
        })}
      </div>
    </section>
  );
}
