const DEPTH = [18, 15, 12, 9, 6, 3];

function Word({ text, x, y, size, fill, side }: { text: string; x: number; y: number; size: number; fill: string; side: string }) {
  const shared = { x, fontSize: size, textAnchor: 'middle' as const };
  return (
    <g>
      <text {...shared} y={y + 18} className="logo-outline">{text}</text>
      <text {...shared} y={y} className="logo-outline">{text}</text>
      {DEPTH.map(depth => <text {...shared} key={depth} y={y + depth} fill={side}>{text}</text>)}
      <text {...shared} y={y} fill={fill}>{text}</text>
    </g>
  );
}

export function Logo() {
  return (
    <svg className="logo" viewBox="0 0 640 400" role="img" aria-label="Ball & Brick">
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
      <g transform="rotate(-4 320 200)">
        <Word text="BALL" x={262} y={170} size={186} fill="url(#logo-ball)" side="#c96a08" />
        <Word text="BRICK" x={320} y={340} size={186} fill="url(#logo-brick)" side="#a81c45" />
        <g className="logo-badge">
          <circle cx="528" cy="112" r="68" fill="#042330" />
          <circle cx="528" cy="106" r="56" fill="url(#logo-badge)" />
          <text x="528" y="136" fontSize="84" textAnchor="middle" fill="#04323a">&amp;</text>
          <ellipse cx="508" cy="76" rx="17" ry="9" fill="#fff" opacity="0.8" transform="rotate(-28 508 76)" />
        </g>
      </g>
    </svg>
  );
}
