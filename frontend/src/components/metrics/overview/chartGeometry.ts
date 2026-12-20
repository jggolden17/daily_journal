// Pure geometry and ink tokens for the Overview's hand-drawn SVG charts.
export const INK = '#374151';
export const INK2 = '#6b7280';
export const AXIS = '#c2c6cc';
export const TICK_CLASS = 'text-[10px] fill-gray-500';
/** Room under the plot for the angled date labels. */
export const X_AXIS_SPACE = 44;

export interface Margins {
  l: number;
  r: number;
  t: number;
  b: number;
}

/** Band scale: one slot per day across the plot. */
export function dayScale(count: number, width: number, m: Margins) {
  const x0 = m.l;
  const x1 = Math.max(m.l + 1, width - m.r);
  const step = (x1 - x0) / Math.max(1, count);
  return { x0, x1, step, cx: (i: number) => x0 + step * (i + 0.5) };
}

/** Linear map from [d0, d1] to [r0, r1]. */
export function linear(d0: number, d1: number, r0: number, r1: number) {
  return (v: number) => r0 + ((v - d0) / (d1 - d0 || 1)) * (r1 - r0);
}

/** Path through points, lifting the pen at nulls. */
export function linePath(points: Array<[number, number] | null>): string {
  let d = '';
  let pen = false;
  for (const p of points) {
    if (!p) {
      pen = false;
      continue;
    }
    d += `${pen ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`;
    pen = true;
  }
  return d;
}

// A curve through every point (Catmull-Rom as cubic Béziers); `move` starts a new subpath, else it continues with a line.
function smoothThrough(pts: Array<[number, number]>, move: boolean): string {
  const f = (n: number) => n.toFixed(1);
  let d = `${move ? 'M' : 'L'}${f(pts[0][0])},${f(pts[0][1])}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const [p1, p2] = [pts[i], pts[i + 1]];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${f(c1[0])},${f(c1[1])} ${f(c2[0])},${f(c2[1])} ${f(p2[0])},${f(p2[1])}`;
  }
  return d;
}

/**
 * Closed area between smooth upper and lower curves through the points, one shape per unbroken run.
 *
 * A run of one point is drawn as a bar `single` px either side (none when 0).
 */
export function bandPath(points: Array<{ x: number; lo: number; hi: number } | null>, single = 0): string {
  const runs: Array<Array<{ x: number; lo: number; hi: number }>> = [];
  let run: Array<{ x: number; lo: number; hi: number }> = [];
  for (const p of points) {
    if (p) run.push(p);
    else if (run.length) {
      runs.push(run);
      run = [];
    }
  }
  if (run.length) runs.push(run);
  return runs
    .filter((r) => r.length > 1 || single > 0)
    .map((r) => {
      if (r.length === 1) {
        const p = r[0];
        return `M${(p.x - single).toFixed(1)},${p.hi.toFixed(1)}H${(p.x + single).toFixed(1)}V${p.lo.toFixed(1)}H${(p.x - single).toFixed(1)}Z`;
      }
      const top = smoothThrough(r.map((p) => [p.x, p.hi] as [number, number]), true);
      const bottom = smoothThrough([...r].reverse().map((p) => [p.x, p.lo] as [number, number]), false);
      return `${top}${bottom}Z`;
    })
    .join('');
}
