import { PRESET_LABELS, rangeForPreset, type MetricsRange, type RangePreset } from '../../utils/metricsRange';

interface RangeControlProps {
  value: MetricsRange;
  onChange: (range: MetricsRange) => void;
  presets: readonly RangePreset[];
  /** Earliest date with data, bounding "All" and the custom date fields. */
  earliest: string | null;
}

/** Segmented range presets; "Custom" adds From and To date fields underneath. */
export function RangeControl({ value, onChange, presets, earliest }: RangeControlProps) {
  const pick = (preset: RangePreset) => {
    if (preset === 'custom') onChange({ ...value, preset: 'custom' });
    else onChange(rangeForPreset(preset, earliest));
  };

  return (
    <div className="flex flex-col gap-2 sm:items-end">
      <div className="inline-flex flex-wrap gap-0.5 p-0.5 bg-mist/70 rounded-lg" role="radiogroup" aria-label="Date range">
        {presets.map((p) => (
          <button
            key={p}
            type="button"
            role="radio"
            aria-checked={value.preset === p}
            onClick={() => pick(p)}
            className={`px-2.5 py-1 text-[13px] rounded-md transition-colors ${
              value.preset === p ? 'bg-white text-gray-900 shadow-sm font-medium' : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            {PRESET_LABELS[p]}
          </button>
        ))}
      </div>
      {value.preset === 'custom' && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-gray-600 sm:justify-end">
          <label className="flex items-center gap-1.5">
            From
            <input
              type="date"
              value={value.from}
              min={earliest ?? undefined}
              max={value.to}
              onChange={(e) => e.target.value && onChange({ ...value, from: e.target.value })}
              className="border border-gray-300 rounded-md px-2 py-1 bg-white"
            />
          </label>
          <label className="flex items-center gap-1.5">
            to
            <input
              type="date"
              value={value.to}
              min={value.from}
              onChange={(e) => e.target.value && onChange({ ...value, to: e.target.value })}
              className="border border-gray-300 rounded-md px-2 py-1 bg-white"
            />
          </label>
        </div>
      )}
    </div>
  );
}
