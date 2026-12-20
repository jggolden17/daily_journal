// Which chart the Overview shows: a chip row on a phone, tiles with last-30-day figures on desktop.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { formatHours, type TileFigures } from './overviewMaths';

export type OverviewChart = 'mood' | 'sleep' | 'productivity' | 'activity' | 'rhr' | 'hrv';

const MAIN: ReadonlyArray<{ key: OverviewChart; label: string }> = [
  { key: 'mood', label: 'Mood & volatility' },
  { key: 'sleep', label: 'Sleep & quality' },
  { key: 'productivity', label: 'Productivity' },
  { key: 'activity', label: 'Activity' },
];
const MORE: ReadonlyArray<{ key: OverviewChart; label: string }> = [
  { key: 'rhr', label: 'Resting HR' },
  { key: 'hrv', label: 'HRV' },
];

const fmt1 = (v: number | null) => (v == null ? '–' : v.toFixed(1));

interface Props {
  value: OverviewChart;
  onChange: (chart: OverviewChart) => void;
  /** Offer More (resting HR, HRV) and steps figures: Fitbit is connected. */
  healthEnabled: boolean;
  figures: TileFigures | null;
}

function useDismiss(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => ref.current && !ref.current.contains(e.target as Node) && close();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, close]);
  return ref;
}

function MoreMenu({ value, onPick, align }: { value: OverviewChart; onPick: (c: OverviewChart) => void; align: 'left' | 'right' }) {
  return (
    <div role="menu" className={`absolute z-20 mt-1.5 ${align === 'right' ? 'right-0' : 'left-0'} min-w-[160px] bg-white border border-gray-200 rounded-lg shadow-lg py-1`}>
      {MORE.map((m) => (
        <button
          key={m.key}
          type="button"
          role="menuitemradio"
          aria-checked={value === m.key}
          onClick={() => onPick(m.key)}
          className={`block w-full text-left px-3 py-2 text-sm hover:bg-gray-50 ${value === m.key ? 'text-gray-900 font-medium' : 'text-gray-700'}`}
        >
          {m.label}
          <span className="ml-1.5 text-[10px] text-gray-500 border border-gray-200 rounded px-1">Fitbit</span>
        </button>
      ))}
    </div>
  );
}

function Tile({ on, label, value, unit, sub, onClick }: { on: boolean; label: string; value: string; unit?: string; sub: ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={`text-left rounded-xl px-3.5 py-3 transition-colors ${on ? 'border-2 border-jade-600 bg-jade-100 px-[13px] py-[11px]' : 'border border-gray-200 bg-white hover:border-gray-300'}`}
    >
      <div className="text-xs text-gray-600">{label}</div>
      <div className="mt-0.5 text-[22px] font-semibold text-gray-900 tabular-nums tracking-tight">
        {value}
        {unit && <span className="ml-0.5 text-[13px] font-normal text-gray-500">{unit}</span>}
      </div>
      <div className="text-xs text-gray-600 mt-0.5 truncate">{sub}</div>
    </button>
  );
}

/** Chips (phone) or tiles (desktop) choosing one chart; More holds resting HR and HRV when Fitbit is on. */
export function OverviewPicker({ value, onChange, healthEnabled, figures }: Props) {
  const [moreOpen, setMoreOpen] = useState<'chips' | 'tiles' | null>(null);
  const close = useCallback(() => setMoreOpen(null), []);
  const chipsRef = useDismiss(moreOpen === 'chips', close);
  const tilesRef = useDismiss(moreOpen === 'tiles', close);
  const pick = (c: OverviewChart) => {
    onChange(c);
    setMoreOpen(null);
  };
  const moreOn = MORE.some((m) => m.key === value);
  const moreLabel = MORE.find((m) => m.key === value)?.label ?? 'More';
  const f = figures;
  const delta = f?.moodDelta != null ? ` · ${f.moodDelta >= 0 ? '▲' : '▼'} ${Math.abs(f.moodDelta).toFixed(1)} vs prev` : '';

  return (
    <div>
      <div className="text-xs text-gray-500 mb-1.5">
        Show<span className="hidden md:inline"> · figures are for the last 30 days</span>
      </div>

      {/* Phone: chips */}
      <div ref={chipsRef} className="md:hidden relative">
        <div className="flex gap-1.5 overflow-x-auto -mx-4 px-4 pb-1 [scrollbar-width:none]" role="radiogroup" aria-label="Chart">
          {MAIN.map((m) => (
            <button
              key={m.key}
              type="button"
              role="radio"
              aria-checked={value === m.key}
              onClick={() => pick(m.key)}
              className={`flex-none px-3 py-1.5 text-[13px] rounded-full border transition-colors ${
                value === m.key ? 'bg-jade-600 border-jade-600 text-white' : 'bg-white border-gray-200 text-gray-800'
              }`}
            >
              {m.label}
            </button>
          ))}
          {healthEnabled && (
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={moreOpen === 'chips'}
              onClick={() => setMoreOpen(moreOpen === 'chips' ? null : 'chips')}
              className={`flex-none px-3 py-1.5 text-[13px] rounded-full border transition-colors ${
                moreOn ? 'bg-jade-600 border-jade-600 text-white' : 'bg-white border-gray-200 text-gray-800'
              }`}
            >
              {moreLabel} ▾
            </button>
          )}
        </div>
        {moreOpen === 'chips' && <MoreMenu value={value} onPick={pick} align="right" />}
      </div>

      {/* Desktop: tiles */}
      <div ref={tilesRef} className={`hidden md:grid gap-2.5 relative ${healthEnabled ? 'grid-cols-[repeat(4,1fr)_0.7fr]' : 'grid-cols-4'}`}>
        <Tile on={value === 'mood'} label="Mood & volatility" value={fmt1(f?.mood ?? null)} unit="/7" sub={`volatility ${fmt1(f?.volatility ?? null)}${delta}`} onClick={() => pick('mood')} />
        <Tile
          on={value === 'sleep'}
          label="Sleep & quality"
          value={f?.hoursAsleep != null ? formatHours(f.hoursAsleep) : '–'}
          sub={`quality ${fmt1(f?.quality ?? null)}/7`}
          onClick={() => pick('sleep')}
        />
        <Tile on={value === 'productivity'} label="Productivity" value={fmt1(f?.productivity ?? null)} unit="/14" sub="paid + personal" onClick={() => pick('productivity')} />
        <Tile
          on={value === 'activity'}
          label="Activity"
          value={fmt1(f?.activity ?? null)}
          unit="/7"
          sub={healthEnabled && f?.steps != null ? `${(f.steps / 1000).toFixed(1)}k steps a day` : 'your score'}
          onClick={() => pick('activity')}
        />
        {healthEnabled && (
          <div className="relative">
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={moreOpen === 'tiles'}
              onClick={() => setMoreOpen(moreOpen === 'tiles' ? null : 'tiles')}
              className={`w-full h-full text-left rounded-xl px-3.5 py-3 flex flex-col justify-center ${
                moreOn ? 'border-2 border-jade-600 bg-jade-100 px-[13px]' : 'border border-dashed border-gray-300 bg-gray-50 hover:border-gray-400'
              }`}
            >
              <span className="text-sm text-gray-700">{moreLabel} ▾</span>
              <span className="text-xs text-gray-500 mt-0.5">Resting HR · HRV</span>
            </button>
            {moreOpen === 'tiles' && <MoreMenu value={value} onPick={pick} align="right" />}
          </div>
        )}
      </div>
    </div>
  );
}
