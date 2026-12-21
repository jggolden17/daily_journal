// Palette tokens for inline styles and SVG ("Jade pebble morning"). Tailwind's `jade` palette mirrors these.
export const JADE = {
  accent: '#404E3B',
  sage: '#7B9669',
  lightSage: '#BAC8B1',
  slate: '#6C8480',
  mist: '#E6E6E6',
  empty: '#EEEEEE',
  tint: '#EEF2EB',
  tintLine: '#d6dfd0',
} as const;

// Kinds of "done" are three lightness steps of one green; position and labels carry identity.
export const DONE_KIND_COLOURS = {
  written: JADE.accent,
  ratings: JADE.sage,
  sleep: JADE.lightSage,
} as const;

// 1-7 rating ramp, light to dark. Steps 5-7 take white text.
export const SCALE_COLOURS = ['#e8ede4', '#cfdac8', '#b3c4a8', '#93ab84', '#7b9669', '#5c7350', '#404e3b'] as const;

/** Background colour for a 1-7 rating. */
export function scaleColour(value: number): string {
  const step = Math.min(7, Math.max(1, Math.round(value)));
  return SCALE_COLOURS[step - 1];
}

/** Text colour that stays readable on `scaleColour(value)`. */
export function scaleTextColour(value: number): string {
  return Math.round(value) >= 5 ? '#ffffff' : '#1f2937';
}

// ---- Charts (metrics v2) ----
/** Second series beside the accent (one lightness step; always direct-labelled). */
export const SECOND_SERIES = '#7b9669';
/** Volatility whiskers beside accent mood dots. */
export const WHISKER = '#93ab84';
/** Neutral for "not rated", gridlines stay lighter. */
export const NOT_RATED = '#d1d5db';
/** Placeholder bars for a productivity part with no score that day: paid darker, personal lighter. */
export const MISSING_PAID = '#bcc1c8';
export const MISSING_PERSONAL = '#dfe2e6';
export const GRID = '#eef0f2';
/** Awake in sleep stages: an outline only, never a fill. */
export const AWAKE_OUTLINE = '#9aa3ad';
export const STAGE_COLOURS = { deep: '#404E3B', light: '#7B9669', rem: '#BAC8B1' } as const;
/** Five quality bins (1-2, 3, 4, 5, 6-7) on the green ramp; the light end needs QUALITY_EDGE as an outline. */
export const QUALITY_BINS = ['#b3c4a8', '#93ab84', '#7b9669', '#5c7350', '#404e3b'] as const;
export const QUALITY_EDGE = '#93ab84';
export const QUALITY_BIN_LABELS = ['1–2', '3', '4', '5', '6–7'] as const;

/** Quality bin index 0-4 for a 1-7 rating. */
export function qualityBin(q: number): number {
  return q <= 2 ? 0 : q >= 6 ? 4 : Math.round(q) - 2;
}

/** Diverging 1-7 around a neutral 4: slate-blue below, green above (validated; browns failed across polarity). */
export const DIVERGING_1_7 = ['#3d6f9a', '#7ea8c9', '#a9c5dc', '#e6e6e6', '#93ab84', '#5c7350', '#2f3a2b'] as const;
