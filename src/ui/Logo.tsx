import type { CSSProperties } from 'react';

const DEPTHS = [18, 15, 12, 9, 6, 3];
const SIZE = 186;

/** Letter positions in Lilita One at the logo's size, so that each letter can move on its own. */
const WORDS = [
  { fill: 'url(#logo-ball)', side: '#c96a08', y: 170, letters: [['B', 65], ['A', 175.5], ['L', 297.3], ['L', 378.2]] },
  { fill: 'url(#logo-brick)', side: '#a81c45', y: 340, letters: [['B', 60], ['R', 170.7], ['I', 280.4], ['C', 360.2], ['K', 464.6]] },
] as const;
const BADGE_ORDER = 9;

const dropOrder = (order: number) => ({ '--order': order }) as CSSProperties;

/** With `dropIn`, the letters fall into place one after another. */
export function Logo({ dropIn = false }: { dropIn?: boolean }) {
  return (
    <svg className={`logo ${dropIn ? 'logo-drop-in' : ''}`} viewBox="0 0 640 400" role="img" aria-label="Ball & Brick">
      <defs>
        <linearGradient id="logo-ball" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0.2" stopColor="#ffe98a" />
          <stop offset="0.55" stopColor="#ffc928" />
          <stop offset="0.9" stopColor="#ff9f1c" />
        </linearGradient>
        <linearGradient id="logo-brick" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0.2" stopColor="#ffa08c" />
          <stop offset="0.55" stopColor="#ff5d5d" />
          <stop offset="0.9" stopColor="#ee3f58" />
        </linearGradient>
        <radialGradient id="logo-badge" cx="0.35" cy="0.28" r="0.8">
          <stop offset="0" stopColor="#d4fff0" />
          <stop offset="0.45" stopColor="#3fe3b0" />
          <stop offset="1" stopColor="#0f9f86" />
        </radialGradient>
      </defs>
      <g transform="rotate(-4 320 200)" fontSize={SIZE}>
        {/* Outlines are drawn first, so that no letter's outline covers its neighbour. */}
        {['outline', 'face'].map(layer => WORDS.map((word, wordIndex) => word.letters.map(([letter, x], index) => (
          <g key={`${layer}-${wordIndex}-${index}`} className="logo-letter" style={dropOrder(wordIndex * 4 + index)}>
            {layer === 'outline' ? <>
              <text x={x} y={word.y + 18} className="logo-outline">{letter}</text>
              <text x={x} y={word.y} className="logo-outline">{letter}</text>
            </> : <>
              {DEPTHS.map(depth => <text x={x} key={depth} y={word.y + depth} fill={word.side}>{letter}</text>)}
              <text x={x} y={word.y} fill={word.fill}>{letter}</text>
            </>}
          </g>
        ))))}
        <g className="logo-letter" style={dropOrder(BADGE_ORDER)}>
          <circle cx="528" cy="112" r="68" fill="#042330" />
          <circle cx="528" cy="106" r="56" fill="url(#logo-badge)" />
          <text x="528" y="136" fontSize="84" textAnchor="middle" fill="#04323a">&amp;</text>
          <ellipse cx="508" cy="76" rx="17" ry="9" fill="#fff" opacity="0.8" transform="rotate(-28 508 76)" />
        </g>
      </g>
    </svg>
  );
}
