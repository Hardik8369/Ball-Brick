import { useEffect, useState, type FormEvent } from 'react';
import { ACHIEVEMENTS } from '../game/Achievements';
import type { HighScore, PlayerProfile, SessionResult } from '../types';
import { Icon } from './Icon';
import { prefersReducedMotion } from './motion';
import { Panel } from './Panel';

export function ProfilePanel({ profile, onSave, onInvalid, onBack }: {
  profile: PlayerProfile | null;
  onSave: (profile: PlayerProfile) => void;
  onInvalid: (message: string) => void;
  onBack?: () => void;
}) {
  const [name, setName] = useState(profile?.name ?? '');
  const [age, setAge] = useState(profile ? String(profile.age) : '');

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextName = name.trim().slice(0, 20);
    const nextAge = Number(age);
    if (!nextName) onInvalid('Enter a player name to continue.');
    else if (!Number.isInteger(nextAge) || nextAge < 1 || nextAge > 120) onInvalid('Enter an age from 1 to 120.');
    else onSave({ name: nextName, age: nextAge });
  };

  return (
    <Panel title={profile ? 'Player details' : 'Welcome!'} ribbon="mint" className="panel-small panel-clear" onBack={onBack}>
      <p className="panel-text">Pick the name to show beside your top score. It stays on this device.</p>
      <form className="profile-form" onSubmit={submit}>
        <label htmlFor="player-name">Player name</label>
        <input id="player-name" name="playerName" type="text" value={name} onChange={event => setName(event.target.value)} maxLength={20} autoComplete="nickname" placeholder="Your nickname" required autoFocus />
        <label htmlFor="player-age">Age</label>
        <input id="player-age" name="playerAge" type="number" value={age} onChange={event => setAge(event.target.value)} min={1} max={120} inputMode="numeric" placeholder="Your age" required />
        <button className="toy-button toy-sunny toy-large" type="submit"><Icon name="check" />{profile ? 'Save details' : 'Start playing'}</button>
      </form>
    </Panel>
  );
}

export function AchievementsPanel({ unlocked, onClose }: { unlocked: string[]; onClose: () => void }) {
  return (
    <Panel title="Awards" ribbon="grape" onBack={onClose} onDismiss={onClose}>
      <p className="panel-text"><strong>{unlocked.length}</strong> of {ACHIEVEMENTS.length} unlocked</p>
      <ul className="awards">
        {ACHIEVEMENTS.map(({ id, title, description }) => {
          const done = unlocked.includes(id);
          return (
            <li className={done ? 'award award-done' : 'award'} key={id}>
              <span className="award-badge"><Icon name={done ? 'star' : 'lock'} /></span>
              <span><strong>{title}</strong><small>{description}</small></span>
              <em>{done ? 'Done' : 'Locked'}</em>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

export function ScoresPanel({ scores, unavailable, onClose }: { scores: HighScore[]; unavailable: boolean; onClose: () => void }) {
  const [best] = scores;
  return (
    <Panel title="Top score" ribbon="sunny" className="panel-small" onBack={onClose} onDismiss={onClose}>
      <div className="podium">
        <Icon name="trophy" />
        {best && !unavailable
          ? <><strong>{best.score.toLocaleString('en-US')}</strong><span>{best.name}</span></>
          : <span>{unavailable ? 'Scores can’t be loaded. Check that the game server is running.' : 'No scores yet. Set the first record!'}</span>}
      </div>
      <p className="option-note">Shared by everyone who plays on this game server.</p>
    </Panel>
  );
}

export function ExitPanel({ onStay, onLeave }: { onStay: () => void; onLeave: () => void }) {
  return (
    <Panel title="Leaving?" className="panel-small" onDismiss={onStay}>
      <p className="panel-text">Browsers may not let a page close its own tab. If this one stays open, you can close it yourself.</p>
      <div className="panel-actions">
        <button className="toy-button toy-mint toy-large" onClick={onStay}>Stay here</button>
        <button className="toy-button toy-coral" onClick={onLeave}><Icon name="exit" />Close tab</button>
      </div>
    </Panel>
  );
}

const COUNT_UP_MS = 1_100;

function CountUp({ value }: { value: number }) {
  const [shown, setShown] = useState(() => (prefersReducedMotion() ? value : 0));
  useEffect(() => {
    if (prefersReducedMotion()) return;
    let frame = 0;
    let started: number | null = null;
    const step = (now: number) => {
      started ??= now;
      const progress = Math.min(1, (now - started) / COUNT_UP_MS);
      setShown(Math.round(value * (1 - (1 - progress) ** 3)));
      if (progress < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <strong className="result-score" role="img" aria-label={`${value.toLocaleString('en-US')} points`}>{shown.toLocaleString('en-US')}</strong>;
}

export interface GameResult {
  result: SessionResult;
  score: number;
  level: number;
  /** The top score on the board, once it is known. */
  best: number | null;
  isNewBest: boolean;
  message: string;
}

export function ResultPanel({ outcome, onPlayAgain, onMenu }: { outcome: GameResult; onPlayAgain: () => void; onMenu: () => void }) {
  const won = outcome.result === 'won';
  return <>
    <Panel title={won ? 'Victory!' : 'Game over'} ribbon={won ? 'sunny' : 'coral'} className="panel-result">
      <div className="result-stars" aria-hidden="true">
        {/* One star for playing, one for reaching level 3 and one for winning. */}
        {[1, 3, 6].map(needed => <Icon key={needed} name="star" className={(won ? 6 : outcome.level) >= needed ? 'star-on' : 'star-off'} />)}
      </div>
      <p className="result-label">Your score</p>
      <CountUp value={outcome.score} />
      {outcome.isNewBest && <p className="new-best">New best!</p>}
      <dl className="stats">
        <div><dt>Best score</dt><dd>{outcome.best === null ? '–' : outcome.best.toLocaleString('en-US')}</dd></div>
        <div><dt>Level reached</dt><dd>{outcome.level}<small>/5</small></dd></div>
      </dl>
      <p className="panel-text result-message">{outcome.message}</p>
      <div className="panel-actions">
        <button className="toy-button toy-sunny toy-large" onClick={onPlayAgain}><Icon name="restart" />Play again</button>
        <button className="toy-button toy-mint" onClick={onMenu}><Icon name="home" />Main menu</button>
      </div>
    </Panel>
    {won && <Confetti />}
  </>;
}

const CONFETTI_COLORS = ['#ff5d5d', '#ffc928', '#2fdca6', '#38b0ff', '#b45cf0'];

export function Confetti() {
  return (
    <div className="confetti" aria-hidden="true">
      {Array.from({ length: 28 }, (_, index) => (
        <i key={index} style={{
          left: `${(index * 37) % 100}%`,
          background: CONFETTI_COLORS[index % CONFETTI_COLORS.length],
          animationDelay: `${(index % 9) * 0.13}s`,
          animationDuration: `${1.9 + (index % 5) * 0.25}s`,
        }} />
      ))}
    </div>
  );
}

const LEVEL_COMPLETE_MS = 1_700;

/** A short celebration between levels. A tap, Enter or Space moves on at once. */
export function LevelComplete({ level, score, onDone }: { level: number; score: number; onDone: () => void }) {
  useEffect(() => {
    const timer = window.setTimeout(onDone, LEVEL_COMPLETE_MS);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || (event.key !== 'Enter' && event.key !== ' ')) return;
      event.preventDefault();
      onDone();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onDone]);

  return (
    <div className="dialog-backdrop level-complete" role="status" onPointerDown={onDone}>
      <div className="panel panel-small">
        <h2 className="ribbon ribbon-mint"><span>Level {level} complete</span></h2>
        <div className="panel-body">
          <div className="result-stars" aria-hidden="true">{[0, 1, 2].map(star => <Icon key={star} name="star" className="star-on" />)}</div>
          <p className="result-label">Score so far</p>
          <strong className="result-score">{score.toLocaleString('en-US')}</strong>
        </div>
      </div>
      <Confetti />
    </div>
  );
}
