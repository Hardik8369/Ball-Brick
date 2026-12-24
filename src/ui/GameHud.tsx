import type { CSSProperties, Ref } from 'react';
import type { TimedPowerUp } from '../game/ArcadeScene';
import { Icon } from './Icon';

const HEART_SLOTS = 5;
const POWER_UPS = [
  { kind: 'wide', label: 'Wide' },
  { kind: 'slow', label: 'Slow' },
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
  paused: boolean;
  canPause: boolean;
  onPause: () => void;
  onQuit: () => void;
}

export function GameHud({ ref, level, levelName, score, lives, bricks, boss, timers, paused, canPause, onPause, onQuit }: GameHudProps) {
  const cleared = bricks.total > 0 ? 1 - bricks.remaining / bricks.total : 0;
  const bossShare = boss.maximum > 0 ? Math.max(0, boss.current / boss.maximum) : 0;
  return (
    <section className={`hud ${paused ? 'hud-paused' : ''}`} aria-label="Game status" ref={ref}>
      <button className="toy-button toy-coral toy-square hud-quit" aria-label="Quit to menu" onClick={onQuit}><Icon name="home" /></button>
      <div className="hud-panel">
        <div className="hud-level"><small>Level</small><strong>{level}<i>/5</i></strong></div>
        <div className="hud-score"><small>Score</small><strong>{score.toLocaleString('en-US')}</strong></div>
        <div className="hud-lives" role="img" aria-label={`${lives} ${lives === 1 ? 'life' : 'lives'} left`}>
          {Array.from({ length: HEART_SLOTS }, (_, index) => (
            <Icon key={index} name="heart" className={index < lives ? 'heart-full' : 'heart-empty'} />
          ))}
        </div>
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
        {POWER_UPS.map(({ kind, label }) => {
          const timer = timers[kind];
          return timer && (
            <div className={`hud-bar hud-timer hud-timer-${kind}`} key={kind}>
              <span className="timer-fill" key={timer.id} style={{ '--duration': `${timer.durationMs}ms` } as CSSProperties} />
              <b><Icon name={kind} />{label}</b>
            </div>
          );
        })}
      </div>
    </section>
  );
}
