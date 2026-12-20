// Color gradient from black (1) to orange/amber (3-4) to green (7)
// Using neutral, muted tones
export const getColorForValue = (value: number): string => {
  if (value === 1) return '#2d2d2d'; // Dark gray/black
  if (value === 2) return '#525252'; // Medium dark gray
  if (value === 3) return '#c9730a'; // Muted amber/orange
  if (value === 4) return '#d97706'; // Amber
  if (value === 5) return '#84a31a'; // Muted yellow-green
  if (value === 6) return '#5a8a0a'; // Muted green
  if (value === 7) return '#15803d'; // Muted bright green
  return '#ffffff'; // White for empty
};
