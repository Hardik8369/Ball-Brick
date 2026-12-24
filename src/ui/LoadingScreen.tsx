import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Logo } from './Logo';
import { prefersReducedMotion } from './motion';

const TIPS = [
  'Hit the ball with the edge of the bat to aim it sideways.',
  'Get the ball above the bricks and let it do the work.',
  'Catch falling gems to widen the bat, slow the ball or gain a life.',
  'Expert mode has armoured bricks that take two hits.',
  'Press Esc or the pause button whenever you need a break.',
];
const TIP_MS = 3_000;
/** The bar never fills faster than this, so the animation can be seen even when everything is ready at once. */
const FASTEST_FILL_MS = 1_150;
const BOUNCE_MS = 270;
const BRICK_COLORS = ['#ff5d5d', '#ff9838', '#ffc928', '#25cf9c', '#2fa8f0'];
const PIECES = [[-26, -22], [24, -26], [-18, 20], [28, 16]];
const BALL_TOP = 58;
const BALL_BOTTOM = 150;

interface LoadingScreenProps {
  /** The share of the loading work that is really finished, from 0 to 1. */
  progress: number;
  /** The menu is already showing underneath and this screen is fading out. */
  leaving: boolean;
}

export function LoadingScreen({ progress, leaving }: LoadingScreenProps) {
  const target = useRef(progress);
  const fill = useRef<HTMLSpanElement>(null);
  const percent = useRef<HTMLElement>(null);
  const ball = useRef<SVGGElement>(null);
  const bat = useRef<SVGGElement>(null);
  const bricks = useRef<SVGGElement>(null);
  const [tip, setTip] = useState(() => Math.floor(Math.random() * TIPS.length));

  useEffect(() => { target.current = leaving ? 1 : progress; }, [leaving, progress]);

  useEffect(() => {
    const timer = window.setInterval(() => setTip(current => (current + 1) % TIPS.length), TIP_MS);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const still = prefersReducedMotion();
    let frame = 0;
    let started: number | null = null;
    let previous = 0;
    let shown = 0;
    let broken = 0;
    let lastBounce = -1;
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      started ??= now;
      const elapsed = now - started;
      shown = Math.min(target.current, shown + (elapsed - previous) / FASTEST_FILL_MS);
      previous = elapsed;
      if (fill.current) fill.current.style.transform = `scaleX(${shown})`;
      if (percent.current) percent.current.textContent = `${Math.round(shown * 100)}%`;

      // The ball flies to the next brick, which breaks once enough has loaded.
      const bounce = Math.floor(elapsed / BOUNCE_MS);
      const phase = (elapsed % BOUNCE_MS) / BOUNCE_MS;
      const count = BRICK_COLORS.length;
      const aim = Math.min(broken, count - 1);
      const x = 60 + aim * 60;
      const height = 1 - Math.abs(phase * 2 - 1);
      if (phase >= 0.5 && bounce !== lastBounce) {
        lastBounce = bounce;
        if (broken < count && shown >= (broken + 0.5) / count) {
          bricks.current?.children[broken].classList.add('broken');
          broken += 1;
        }
      }
      if (still) return;
      const ballX = Number(ball.current?.dataset.x ?? x);
      const nextX = ballX + (x - ballX) * 0.22;
      if (ball.current) ball.current.dataset.x = String(nextX);
      ball.current?.setAttribute('transform', `translate(${nextX} ${BALL_BOTTOM + (BALL_TOP - BALL_BOTTOM) * height})`);
      bat.current?.setAttribute('transform', `translate(${nextX} ${phase < 0.12 ? 176 : 172})`);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <div className={`loading-screen ${leaving ? 'loading-leaving' : ''}`} aria-hidden={leaving}>
      <div className="menu-logo"><Logo dropIn /></div>
      <svg className="loading-stage" viewBox="0 0 360 200" aria-hidden="true">
        <g ref={bricks}>
          {BRICK_COLORS.map((color, index) => (
            <g className="loading-brick" key={color} transform={`translate(${60 + index * 60} 28)`}>
              <g className="loading-brick-body">
                <rect x="-26" y="-14" width="52" height="28" rx="8" fill={color} stroke="#021620" strokeWidth="3" />
                <rect x="-20" y="-10" width="40" height="7" rx="3.5" fill="#fff" opacity="0.45" />
              </g>
              {PIECES.map(([x, y]) => (
                <rect className="loading-piece" key={x} x="-5" y="-5" width="10" height="10" rx="3" fill={color} style={{ '--x': `${x}px`, '--y': `${y}px` } as CSSProperties} />
              ))}
            </g>
          ))}
        </g>
        <g ref={bat} transform="translate(180 172)">
          <rect x="-48" y="-9" width="96" height="19" rx="9.5" fill="#ff5d5d" stroke="#021620" strokeWidth="3" />
          <rect x="-48" y="-9" width="22" height="19" rx="9.5" fill="#ffc928" stroke="#021620" strokeWidth="3" />
          <rect x="26" y="-9" width="22" height="19" rx="9.5" fill="#ffc928" stroke="#021620" strokeWidth="3" />
        </g>
        <g ref={ball} transform={`translate(180 ${BALL_BOTTOM})`}>
          <circle r="11" fill="#fffbef" stroke="#021620" strokeWidth="3.5" />
          <circle cx="-3.5" cy="-4" r="2.6" fill="#fff" />
        </g>
      </svg>
      <div className="loading-status">
        <div className="loading-bar" role="progressbar" aria-label="Loading" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
          <span ref={fill} />
          <b ref={percent} aria-hidden="true">0%</b>
        </div>
        <p className="loading-tip" key={tip}><strong>Tip</strong> {TIPS[tip]}</p>
      </div>
    </div>
  );
}
