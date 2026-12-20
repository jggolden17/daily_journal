import { useEffect, useState } from 'react';
import './treeLoader.css';

// Seed -> tree -> leaves fall -> one leaf lands where the seed was, and the loop starts again from it.
// [x, y, fill, drift x, drift y, spin degrees, delay s]
const LEAVES: Array<[number, number, string, number, number, number, number]> = [
  [44, 64, '#7B9669', -6, 38, 140, 0],
  [40, 70, '#BAC8B1', -14, 32, -90, 0.15],
  [77, 56, '#BAC8B1', 10, 44, 160, 0.3],
  [82, 62, '#7B9669', 16, 36, -120, 0.1],
  [52, 40, '#7B9669', -10, 60, 110, 0.25],
  [47, 46, '#BAC8B1', -18, 54, -150, 0.4],
  [70, 41, '#BAC8B1', 8, 62, 130, 0.2],
  [74, 47, '#7B9669', 18, 52, -100, 0.35],
];
// The leaf that becomes the next seed: it grows at (HERO_X, HERO_Y) and lands on the seed's spot.
const HERO_X = 66;
const HERO_Y = 58;
const SEED_X = 60;
const SEED_Y = 102;

interface TreeLoaderProps {
  size?: number;
  className?: string;
}

/** The looping line-drawn tree. Decorative: pair it with text or an aria-label on the container. */
export function TreeLoader({ size = 120, className = '' }: TreeLoaderProps) {
  return (
    <svg className={`tree-loader ${className}`} width={size} height={size} viewBox="0 0 120 120" aria-hidden="true">
      <line className="ground" x1="34" y1="104" x2="86" y2="104" />
      <g className="canopy">
        <path className="ln trunk" pathLength={1} d="M60 104 C60 92 61 80 60 62" />
        <path className="ln br" pathLength={1} d="M60 84 C54 80 48 74 44 66" />
        <path className="ln br" pathLength={1} d="M60 76 C67 72 73 66 77 58" />
        <path className="ln br" pathLength={1} d="M60 64 C56 56 54 50 52 42" />
        <path className="ln br" pathLength={1} d="M60 64 C65 57 68 50 70 43" />
        {LEAVES.map(([x, y, fill, dx, dy, r, d]) => (
          <g key={`${x}-${y}`} transform={`rotate(${(x - 60) * 2} ${x} ${y})`}>
            <ellipse
              className="leaf"
              cx={x}
              cy={y}
              rx="4.2"
              ry="2.4"
              fill={fill}
              style={{ ['--dx' as string]: `${dx}px`, ['--dy' as string]: `${dy}px`, ['--r' as string]: `${r}deg`, animationDelay: `${d}s` }}
            />
          </g>
        ))}
      </g>
      <ellipse
        className="hero"
        cx={HERO_X}
        cy={HERO_Y}
        rx="4.2"
        ry="2.4"
        style={{ ['--hx' as string]: `${SEED_X - HERO_X}px`, ['--hy' as string]: `${SEED_Y - HERO_Y}px` }}
      />
      <ellipse className="seed" cx={SEED_X} cy={SEED_Y} rx="4.2" ry="2.4" />
    </svg>
  );
}

// Only show a loader once loading has taken longer than this, so fast loads never flash it.
const SHOW_AFTER_MS = 300;

// When one loader hands over to another (start-up tree in index.html -> auth -> day page), the next
// shows at once instead of blanking for SHOW_AFTER_MS.
const HANDOVER_MS = 1000;
// The page took longer than SHOW_AFTER_MS to start, so index.html's start-up tree was on screen.
let lastVisibleAt = performance.now() > SHOW_AFTER_MS ? Date.now() : 0;

function useDelayedVisible(): boolean {
  const [visible, setVisible] = useState(() => Date.now() - lastVisibleAt < HANDOVER_MS);
  useEffect(() => {
    const id = visible ? undefined : window.setTimeout(() => setVisible(true), SHOW_AFTER_MS);
    return () => {
      window.clearTimeout(id);
      if (visible) lastVisibleAt = Date.now();
    };
  }, [visible]);
  return visible;
}

function todayLabel(): string {
  return new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' });
}

interface LoadingScreenProps {
  /** A short line under the tree; defaults to today's date. Never the word "loading". */
  note?: string;
  /** Fill the viewport (start-up, auth) rather than the parent. */
  fullScreen?: boolean;
}

/** Full-page loader: the tree and a short line, shown after a short delay. */
export function LoadingScreen({ note, fullScreen = true }: LoadingScreenProps) {
  const visible = useDelayedVisible();
  return (
    <div
      className={`${fullScreen ? 'fixed inset-0 z-40' : 'w-full py-16'} flex flex-col items-center justify-center gap-3 bg-white`}
      role="status"
      aria-label={note ?? 'Loading'}
    >
      {visible && (
        <>
          <TreeLoader size={132} />
          <p className="text-sm text-gray-500">{note ?? todayLabel()}</p>
        </>
      )}
    </div>
  );
}

interface InlineLoadingProps {
  text: string;
}

/** Small loader for part of a page: a 30 px tree beside a short line of text. */
export function InlineLoading({ text }: InlineLoadingProps) {
  const visible = useDelayedVisible();
  return (
    <div className="flex items-center gap-2 py-3 text-sm text-gray-500 min-h-[48px]" role="status">
      {visible && (
        <>
          <TreeLoader size={30} />
          <span>{text}</span>
        </>
      )}
    </div>
  );
}
