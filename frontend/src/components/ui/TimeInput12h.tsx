import type { ChangeEvent } from "react";
import {
  from12hParts,
  hhmmTo12hParts,
  type Period,
} from "../../utils/timeFormatting";

interface TimeInput12hProps {
  value: string;
  onChange: (hhmm: string) => void;
  className?: string;
}

const HOURS = Array.from({ length: 12 }, (_, i) => i + 1);
const MINUTES = Array.from({ length: 60 }, (_, i) => i);

const selectClass =
  "px-2 py-2 border border-gray-300 rounded-md bg-white text-gray-900";

export function TimeInput12h({
  value,
  onChange,
  className = "",
}: TimeInput12hProps) {
  const parts = hhmmTo12hParts(value);
  const hour12 = parts?.hour12 ?? "";
  const minutes = parts?.minutes ?? "";
  const period = parts?.period ?? "AM";

  const emitChange = (
    nextHour12: number,
    nextMinutes: number,
    nextPeriod: Period,
  ) => {
    onChange(from12hParts(nextHour12, nextMinutes, nextPeriod));
  };

  const handleHourChange = (e: ChangeEvent<HTMLSelectElement>) => {
    const next = Number(e.target.value);
    if (Number.isNaN(next)) return;
    emitChange(next, typeof minutes === "number" ? minutes : 0, period);
  };

  const handleMinuteChange = (e: ChangeEvent<HTMLSelectElement>) => {
    const next = Number(e.target.value);
    if (Number.isNaN(next)) return;
    emitChange(typeof hour12 === "number" ? hour12 : 12, next, period);
  };

  const handlePeriodChange = (nextPeriod: Period) => {
    emitChange(
      typeof hour12 === "number" ? hour12 : 12,
      typeof minutes === "number" ? minutes : 0,
      nextPeriod,
    );
  };

  return (
    <div className={`flex items-center gap-1.5 flex-1 min-w-0 ${className}`}>
      <select
        value={hour12 === "" ? "" : hour12}
        onChange={handleHourChange}
        className={`${selectClass} flex-1 min-w-0`}
        aria-label="Hour"
      >
        <option value="" disabled>
          --
        </option>
        {HOURS.map((h) => (
          <option key={h} value={h}>
            {h}
          </option>
        ))}
      </select>
      <span className="text-gray-500 font-medium" aria-hidden="true">
        :
      </span>
      <select
        value={minutes === "" ? "" : minutes}
        onChange={handleMinuteChange}
        className={`${selectClass} flex-1 min-w-0`}
        aria-label="Minute"
      >
        <option value="" disabled>
          --
        </option>
        {MINUTES.map((m) => (
          <option key={m} value={m}>
            {String(m).padStart(2, "0")}
          </option>
        ))}
      </select>
      <div className="flex shrink-0 rounded-md overflow-hidden border border-gray-300">
        <button
          type="button"
          onClick={() => handlePeriodChange("AM")}
          className={`px-2.5 py-2 text-sm font-medium transition-colors ${
            period === "AM"
              ? "bg-blue-600 text-white"
              : "bg-white text-gray-700 hover:bg-gray-50"
          }`}
          aria-pressed={period === "AM"}
        >
          AM
        </button>
        <button
          type="button"
          onClick={() => handlePeriodChange("PM")}
          className={`px-2.5 py-2 text-sm font-medium transition-colors border-l border-gray-300 ${
            period === "PM"
              ? "bg-blue-600 text-white"
              : "bg-white text-gray-700 hover:bg-gray-50"
          }`}
          aria-pressed={period === "PM"}
        >
          PM
        </button>
      </div>
    </div>
  );
}
