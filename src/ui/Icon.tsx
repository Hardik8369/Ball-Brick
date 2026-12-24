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
  fire: <path d="M12 21c-4.6 0-7-3.3-6.5-7.5.2-2.3 1.8-3.5 2-5.5 1.8.8 2.3 2 2.5 3.3C11.3 9.2 11.3 6 12.8 3c1.2 3.6 5.7 6 5.7 11.2 0 4-2.6 6.8-6.5 6.8z" />,
  laser: <><path d="M12 3.5c2 1.6 3 3.6 3 6V17H9V9.5c0-2.4 1-4.4 3-6z" /><path d="M8.5 20h7" /></>,
  small: <><path d="M10.5 12h3" strokeWidth="5" /><path d="M3 8.5 6.5 12 3 15.5M21 8.5 17.5 12l3.5 3.5" fill="none" /></>,
  slow: <><circle cx="12" cy="13" r="6.5" fill="none" /><path d="M12 9.8V13l2.2 1.6M9.8 3.5h4.4" fill="none" /></>,
  left: <path d="M15 6 8 12l7 6z" />,
  right: <path d="M9 6l7 6-7 6z" />,
  back: <path d="M13.5 5.5 7 12l6.5 6.5M7.5 12H18" fill="none" strokeWidth="3.4" />,
  restart: <path d="M18.5 12a6.5 6.5 0 1 1-2.2-4.9M17 3.5v4h-4" fill="none" strokeWidth="3" />,
  sound: <><path d="M4.5 10v4h3l4 3.5v-11l-4 3.5z" /><path d="M15 9.5a4 4 0 0 1 0 5M17.5 7a7.5 7.5 0 0 1 0 10" fill="none" /></>,
  shake: <><rect x="8.5" y="5" width="7" height="14" rx="1.5" /><path d="M4.5 9v6M19.5 9v6" /></>,
  help: <><circle cx="12" cy="12" r="8.5" fill="none" /><path d="M9.7 9.7a2.4 2.4 0 1 1 3.4 2.5c-.8.4-1.1.8-1.1 1.5M12 16.5v.1" fill="none" /></>,
  trophy: <><path d="M8 5h8v5a4 4 0 0 1-8 0z" /><path d="M8 6.5H4.8c0 3 1.2 4.5 3.6 4.7M16 6.5h3.2c0 3-1.2 4.5-3.6 4.7M12 14v3.5M8.5 19h7" fill="none" /></>,
  medal: <><path d="M7.5 3.5 10 8.5M16.5 3.5 14 8.5" strokeWidth="4" /><circle cx="12" cy="14.8" r="4.6" fill="none" strokeWidth="2.8" /><circle cx="12" cy="14.8" r=".9" /></>,
  star: <path d="M12 4l2.4 5 5.5.7-4 3.8 1 5.5-4.9-2.7L7.1 19l1-5.5-4-3.8 5.5-.7z" />,
  lock: <><rect x="6" y="11" width="12" height="8" rx="1.5" /><path d="M8.5 11V8.5a3.5 3.5 0 0 1 7 0V11" fill="none" /></>,
  check: <path d="M5.5 12.5 10 17l8.5-9.5" fill="none" strokeWidth="4" />,
  edit: <path d="M5 19l1-4L15.5 5.5l3 3L9 18z" />,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof SHAPES;

export function Icon({ name, className = '' }: { name: IconName; className?: string }) {
  return (
    <svg className={`icon ${className}`} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {SHAPES[name]}
    </svg>
  );
}
