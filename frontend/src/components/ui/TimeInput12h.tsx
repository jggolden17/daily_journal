import { useEffect, useState, type ChangeEvent } from "react";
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

type ParsedTime = {
  hour12: number;
  minutes: number;
};

function formatDisplayValue(value: string): string {
  const parts = hhmmTo12hParts(value);
  if (!parts) return "";
  return `${parts.hour12}:${String(parts.minutes).padStart(2, "0")}`;
}

function toParsedTime(hour12: number, minutes: number): ParsedTime | null {
  if (hour12 < 1 || hour12 > 12 || minutes < 0 || minutes > 59) {
    return null;
  }
  return { hour12, minutes };
}

/** Full parse for blur / commit: colon forms and 3–4 digit compact (e.g. 930 → 9:30). */
function parseDisplayValue(value: string): ParsedTime | null {
  const trimmed = value.trim();
  const colonMatch = /^(\d{1,2}):(\d{1,2})$/.exec(trimmed);
  const compactMatch = /^(\d{1,2})(\d{2})$/.exec(trimmed);
  const match = colonMatch ?? compactMatch;
  if (!match) return null;
  return toParsedTime(Number(match[1]), Number(match[2]));
}

/**
 * Live parse while typing: only unambiguous shapes.
 * Skips 3-digit compact (e.g. "112") which is ambiguous with a prefix of "1123".
 */
function parseLiveDisplayValue(value: string): ParsedTime | null {
  const trimmed = value.trim();
  const colonMatch = /^(\d{1,2}):(\d{1,2})$/.exec(trimmed);
  const compactMatch = /^(\d{2})(\d{2})$/.exec(trimmed);
  const match = colonMatch ?? compactMatch;
  if (!match) return null;
  return toParsedTime(Number(match[1]), Number(match[2]));
}

export function TimeInput12h({
  value,
  onChange,
  className = "",
}: TimeInput12hProps) {
  const parts = hhmmTo12hParts(value);
  const period = parts?.period ?? "AM";
  const [draft, setDraft] = useState(() => formatDisplayValue(value));
  const [isFocused, setIsFocused] = useState(false);

  useEffect(() => {
    if (isFocused) return;
    setDraft(formatDisplayValue(value));
  }, [value, isFocused]);

  const handleTimeChange = (e: ChangeEvent<HTMLInputElement>) => {
    const nextDraft = e.target.value.replace(/[^\d:]/g, "").slice(0, 5);
    setDraft(nextDraft);
    if (!nextDraft) {
      onChange("");
      return;
    }

    const parsed = parseLiveDisplayValue(nextDraft);
    if (parsed) {
      onChange(from12hParts(parsed.hour12, parsed.minutes, period));
    }
  };

  const handlePeriodChange = (nextPeriod: Period) => {
    const parsedDraft = parseDisplayValue(draft);
    const hour12 = parsedDraft?.hour12 ?? parts?.hour12 ?? 12;
    const minutes = parsedDraft?.minutes ?? parts?.minutes ?? 0;
    onChange(from12hParts(hour12, minutes, nextPeriod));
  };

  const handleBlur = () => {
    setIsFocused(false);
    if (!draft) return;
    const parsed = parseDisplayValue(draft);
    if (!parsed) {
      setDraft(formatDisplayValue(value));
      return;
    }
    setDraft(`${parsed.hour12}:${String(parsed.minutes).padStart(2, "0")}`);
    onChange(from12hParts(parsed.hour12, parsed.minutes, period));
  };

  return (
    <div className={`flex items-center gap-2 flex-1 min-w-0 ${className}`}>
      <input
        type="text"
        inputMode="numeric"
        value={draft}
        onChange={handleTimeChange}
        onFocus={() => setIsFocused(true)}
        onBlur={handleBlur}
        placeholder="h:mm"
        aria-label="Time"
        className="w-20 min-w-0 flex-1 px-3 py-2 border border-gray-300 rounded-md bg-white text-gray-900"
      />
      <div className="flex shrink-0 rounded-md overflow-hidden border border-gray-300">
        <button
          type="button"
          onClick={() => handlePeriodChange("AM")}
          className={`px-2 py-2 text-sm font-medium transition-colors ${
            period === "AM"
              ? "bg-jade-600 text-white"
              : "bg-white text-gray-700 hover:bg-gray-50"
          }`}
          aria-pressed={period === "AM"}
        >
          AM
        </button>
        <button
          type="button"
          onClick={() => handlePeriodChange("PM")}
          className={`px-2 py-2 text-sm font-medium transition-colors border-l border-gray-300 ${
            period === "PM"
              ? "bg-jade-600 text-white"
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
