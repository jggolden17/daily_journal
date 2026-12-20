import { getColorForValue } from './ColoredScaleSelect';
import { scaleTextColour } from '../../theme';
import { MetricInfoButton } from './MetricInfoButton';
import type { RatingKey } from '../../utils/metricInfo';

interface MetricsSliderProps {
  value: number | null | undefined;
  onChange: (value: number | null) => void;
  label: string;
  /** When given, shows a Clear button while a value is set. */
  onClear?: () => void;
  /** Shows an (i) button explaining the numbers. */
  info?: RatingKey;
}

export function MetricsSlider({ value, onChange, label, onClear, info }: MetricsSliderProps) {
  const displayValue = value ?? 1;
  // Grey when empty, so an unset metric doesn't look like a 1.
  const color = value == null ? '#9ca3af' : getColorForValue(displayValue);

  return (
    <div className="w-full">
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-1.5">
          <label className="block text-sm font-medium text-gray-700">{label}</label>
          {info && <MetricInfoButton metric={info} />}
        </div>
        <div className="flex items-center gap-2">
          {onClear && value != null && (
            <button
              type="button"
              onClick={onClear}
              aria-label={`Clear ${label}`}
              className="min-h-[36px] px-3 text-sm text-gray-600 border border-gray-300 rounded-md hover:bg-gray-100"
            >
              Clear
            </button>
          )}
          <div
            className="px-3 py-1 rounded-md text-sm font-semibold transition-colors"
            style={{ backgroundColor: color, color: value == null ? '#ffffff' : scaleTextColour(displayValue) }}
          >
            {value ?? '--'}
          </div>
        </div>
      </div>
      <input
        type="range"
        min="1"
        max="7"
        step="1"
        value={displayValue}
        onChange={(e) => {
          const newValue = parseInt(e.target.value);
          onChange(newValue);
        }}
        // An empty slider sits at 1, so tapping 1 fires no change event; commit it on release.
        onPointerUp={(e) => {
          if (value == null) onChange(parseInt(e.currentTarget.value));
        }}
        className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer"
        style={{
          background: `linear-gradient(to right, ${color} 0%, ${color} ${((displayValue - 1) / 6) * 100}%, #e5e7eb ${((displayValue - 1) / 6) * 100}%, #e5e7eb 100%)`,
        }}
      />
      <div className="flex justify-between text-xs text-gray-500 mt-1">
        <span>1</span>
        <span>7</span>
      </div>
    </div>
  );
}
