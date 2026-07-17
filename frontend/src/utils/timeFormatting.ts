export type Period = "AM" | "PM";

export interface HhmmParts {
  hours24: number;
  minutes: number;
}

export interface TwelveHourParts {
  hour12: number;
  minutes: number;
  period: Period;
}

/**
 * Parses an HH:mm string into 24-hour parts.
 */
export function parseHhmm(value: string): HhmmParts | null {
  if (!value) return null;
  const match = /^(\d{1,2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const hours24 = Number(match[1]);
  const minutes = Number(match[2]);
  if (
    Number.isNaN(hours24) ||
    Number.isNaN(minutes) ||
    hours24 < 0 ||
    hours24 > 23 ||
    minutes < 0 ||
    minutes > 59
  ) {
    return null;
  }
  return { hours24, minutes };
}

/**
 * Formats 24-hour parts as an HH:mm string.
 */
export function toHhmm(hours24: number, minutes: number): string {
  return `${String(hours24).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

/**
 * Converts an HH:mm string into 12-hour parts.
 */
export function hhmmTo12hParts(value: string): TwelveHourParts | null {
  const parsed = parseHhmm(value);
  if (!parsed) return null;
  const { hours24, minutes } = parsed;
  const period: Period = hours24 >= 12 ? "PM" : "AM";
  const hour12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return { hour12, minutes, period };
}

/**
 * Converts 12-hour parts into an HH:mm string.
 */
export function from12hParts(
  hour12: number,
  minutes: number,
  period: Period,
): string {
  let hours24: number;
  if (period === "AM") {
    hours24 = hour12 === 12 ? 0 : hour12;
  } else {
    hours24 = hour12 === 12 ? 12 : hour12 + 12;
  }
  return toHhmm(hours24, minutes);
}
