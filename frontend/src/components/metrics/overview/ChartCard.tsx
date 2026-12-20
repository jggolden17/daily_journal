import { useState, type ReactNode } from 'react';

/** White card holding one chart: title, a grey "Details" link that opens how to read it, controls on the right, legend. */
export function ChartCard({ title, badge, details, right, legend, children }: { title: ReactNode; badge?: string; details?: ReactNode; right?: ReactNode; legend?: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="bg-white border border-gray-200 rounded-xl px-3.5 sm:px-4 pt-3.5 pb-2.5 min-w-0">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold text-gray-900">
            {title}
            {badge && <span className="ml-1.5 align-[2px] text-[10px] font-normal text-gray-500 border border-gray-200 rounded px-1">{badge}</span>}
            {details && (
              <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpen(!open)}
                className="ml-2 align-[1px] text-[11px] font-normal text-gray-400 hover:text-gray-600 whitespace-nowrap"
              >
                Details
                <svg viewBox="0 0 12 12" className={`inline-block w-2.5 h-2.5 ml-0.5 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden>
                  <path d="M3 4.5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            )}
          </h2>
          {details && open && <div className="text-xs text-gray-500 mt-1 leading-relaxed max-w-prose">{details}</div>}
        </div>
        {right}
      </div>
      {legend && <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs text-gray-600 mt-2 mb-1">{legend}</div>}
      {children}
    </section>
  );
}

/** A legend entry: a swatch (any node) and its words. */
export function LegendItem({ swatch, children }: { swatch: ReactNode; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      {swatch}
      {children}
    </span>
  );
}

export function SquareSwatch({ colour, edge }: { colour: string; edge?: string }) {
  return <i className="inline-block w-2.5 h-2.5 rounded-[3px]" style={{ background: colour, boxShadow: edge ? `inset 0 0 0 1px ${edge}` : undefined }} />;
}

/** On/off switch in the accent colour, with its label to the right. */
export function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className="inline-flex items-center gap-1.5 text-xs text-gray-600 whitespace-nowrap flex-none py-1">
      <span className={`relative w-[26px] h-4 rounded-full transition-colors ${on ? 'bg-jade-600' : 'bg-gray-300'}`}>
        <span className={`absolute top-0.5 w-3 h-3 rounded-full bg-white transition-all ${on ? 'left-3' : 'left-0.5'}`} />
      </span>
      {label}
    </button>
  );
}

/** Small segmented control for a chart's own view (e.g. Both · Paid · Personal). */
export function Segmented<T extends string>({ label, options, value, onChange }: { label: string; options: ReadonlyArray<readonly [T, string]>; value: T; onChange: (v: T) => void }) {
  return (
    <div className="inline-flex flex-none gap-0.5 p-0.5 bg-mist/70 rounded-lg" role="radiogroup" aria-label={label}>
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
          className={`px-2 py-0.5 text-xs rounded-md transition-colors ${value === v ? 'bg-white text-gray-900 shadow-sm font-medium' : 'text-gray-600 hover:text-gray-900'}`}
        >
          {text}
        </button>
      ))}
    </div>
  );
}
