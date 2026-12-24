import type { ReactNode } from 'react';

/** One family of solid, rounded icons on a 24 by 24 grid. */
const SHAPES = {
  play: <path d="M8.2 5.6v12.8L18.6 12z" />,
  pause: <path d="M8 6.5v11M16 6.5v11" strokeWidth="5" />,
  home: <path d="M4.5 11.5 12 5l7.5 6.5M7 11.5V18h3.4v-3.6h3.2V18H17v-6.5L12 7z" />,
  options: <><path d="M4 7h16M4 12h16M4 17h16" /><circle cx="9" cy="7" r="1.9" /><circle cx="15.5" cy="12" r="1.9" /><circle cx="8" cy="17" r="1.9" /></>,
  exit: <><path d="M13 5H6v14h7" fill="none" /><path d="M11 12h9M16.8 8.6 20.2 12l-3.4 3.4" fill="none" /></>,
  heart: <path d="M12 19 5.2 12.2a4 4 0 0 1 5.7-5.7L12 7.6l1.1-1.1a4 4 0 0 1 5.7 5.7z" />,
  player: <><circle cx="12" cy="8" r="3" /><path d="M6 18.5c.4-3.4 2.8-5 6-5s5.6 1.6 6 5z" /></>,
  flame: <path d="M12 4c.6 3.2 4.8 4.8 4.8 9.3a4.8 4.8 0 0 1-9.6 0c0-2 1-3.2 2-4.3.4 1 .9 1.5 1.5 1.8C10.5 8.5 10.8 6 12 4z" />,
  wide: <><path d="M9 12h6" strokeWidth="5" /><path d="M5.5 8.5 2.5 12l3 3.5M18.5 8.5l3 3.5-3 3.5" fill="none" /></>,
  slow: <><circle cx="12" cy="13" r="6.5" fill="none" /><path d="M12 9.8V13l2.2 1.6M9.8 3.5h4.4" fill="none" /></>,
  left: <path d="M15 6 8 12l7 6z" />,
  right: <path d="M9 6l7 6-7 6z" />,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof SHAPES;

export function Icon({ name, className = '' }: { name: IconName; className?: string }) {
  return (
    <svg className={`icon ${className}`} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {SHAPES[name]}
    </svg>
  );
}
