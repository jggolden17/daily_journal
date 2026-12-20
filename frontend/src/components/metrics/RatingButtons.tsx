import { SCALE_COLOURS, scaleTextColour } from '../../theme';
import { MetricInfoButton } from './MetricInfoButton';
import { METRIC_INFO, type RatingKey } from '../../utils/metricInfo';

interface RatingButtonsProps {
  metric: RatingKey;
  value: number | null | undefined;
  onChange: (value: number | null) => void;
  /** Overrides the metric's label, e.g. "Yesterday's mood". */
  label?: string;
}

/** A 1-7 rating as seven buttons in the scale colours, with the metric's (i) explanation. Tap again to clear. */
export function RatingButtons({ metric, value, onChange, label }: RatingButtonsProps) {
  const info = METRIC_INFO[metric];
  return (
    <div>
      <div className="flex items-center gap-1.5 mb-2">
        <span className="text-sm font-medium text-gray-800">{label ?? info.label}</span>
        <MetricInfoButton metric={metric} />
        {value != null && <span className="ml-auto text-xs text-gray-500">{info.anchors[value - 1]}</span>}
      </div>
      <div className="grid grid-cols-7 gap-1.5" role="radiogroup" aria-label={label ?? info.label}>
        {SCALE_COLOURS.map((colour, i) => {
          const n = i + 1;
          const selected = value === n;
          return (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(selected ? null : n)}
              className={`h-11 rounded-lg text-[15px] font-semibold transition-all ${
                selected ? 'ring-2 ring-offset-1 ring-jade-600 scale-[1.04]' : value != null ? 'opacity-45 hover:opacity-80' : 'hover:brightness-95'
              }`}
              style={{ backgroundColor: colour, color: scaleTextColour(n) }}
            >
              {n}
            </button>
          );
        })}
      </div>
    </div>
  );
}
