import { useEffect, useState } from 'react';

const FIRST_NUMBER = 3;
const STEP_MS = 750;

interface CountdownProps {
  /** Announces the level that is about to start, if it is new. */
  intro?: { level: number; name: string };
  onTick: (remaining: number) => void;
  onDone: () => void;
}

/** Counts 3, 2, 1 before play continues. Pass stable callbacks, because new ones would restart the current number. */
export function Countdown({ intro, onTick, onDone }: CountdownProps) {
  const [remaining, setRemaining] = useState(FIRST_NUMBER);

  useEffect(() => {
    onTick(remaining);
    const timer = window.setTimeout(() => {
      if (remaining > 1) setRemaining(remaining - 1);
      else onDone();
    }, STEP_MS);
    return () => window.clearTimeout(timer);
  }, [onDone, onTick, remaining]);

  return (
    <div className="countdown">
      {intro && <LevelTitle level={intro.level} name={intro.name} />}
      <strong className="countdown-number" key={remaining} role="timer" aria-live="assertive">{remaining}</strong>
    </div>
  );
}

export function LevelTitle({ level, name }: { level: number; name: string }) {
  return (
    <div className="level-title">
      <span>Level {level}</span>
      <strong>{name}</strong>
    </div>
  );
}
