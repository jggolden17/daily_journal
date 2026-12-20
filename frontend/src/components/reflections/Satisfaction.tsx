import { scaleColour, scaleTextColour } from '../../theme';

interface SatisfactionBadgeProps {
  value: number | null;
  className?: string;
}

/** "5/7" on the rating ramp's colour; nothing when unrated. */
export function SatisfactionBadge({ value, className = '' }: SatisfactionBadgeProps) {
  if (value == null) return null;
  const rounded = Math.round(value);
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold tabular-nums ${className}`}
      style={{ backgroundColor: scaleColour(rounded), color: scaleTextColour(rounded) }}
      title={`Satisfaction ${rounded} of 7`}
    >
      {rounded}/7
    </span>
  );
}

interface SatisfactionPickerProps {
  value: number | null;
  onChange: (value: number) => void;
  label: string;
}

/** Seven buttons for a 1-7 satisfaction rating; the chosen one takes its ramp colour. */
export function SatisfactionPicker({ value, onChange, label }: SatisfactionPickerProps) {
  const selected = value == null ? null : Math.round(value);
  return (
    <div role="radiogroup" aria-label={label}>
      <div className="text-sm font-medium text-gray-800 mb-2">{label}</div>
      <div className="grid grid-cols-7 gap-1.5">
        {[1, 2, 3, 4, 5, 6, 7].map((n) => {
          const isSelected = n === selected;
          return (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={isSelected}
              onClick={() => onChange(n)}
              className={`h-11 rounded-lg text-sm tabular-nums transition-colors ${
                isSelected ? 'font-semibold' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
              style={isSelected ? { backgroundColor: scaleColour(n), color: scaleTextColour(n) } : undefined}
            >
              {n}
            </button>
          );
        })}
      </div>
    </div>
  );
}
