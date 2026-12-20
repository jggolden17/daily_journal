import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { dayScale } from './chartGeometry';

/**
 * Hover or tap a day for its values; tap (or click) it again to open the day.
 *
 * Returns the active index, an overlay to draw last in the SVG and the highlight to draw first.
 */
export function useDayPointer(dates: readonly string[], scale: ReturnType<typeof dayScale>, top: number, bottom: number) {
  const [active, setActive] = useState<number | null>(null);
  const [mouse, setMouse] = useState(false);
  const navigate = useNavigate();
  const indexAt = (clientX: number, rect: DOMRect) => {
    const i = Math.floor((clientX - rect.left - scale.x0) / scale.step);
    return i >= 0 && i < dates.length ? i : null;
  };

  const overlay = (
    <rect
      x={scale.x0}
      y={top}
      width={scale.x1 - scale.x0}
      height={Math.max(0, bottom - top)}
      fill="transparent"
      style={{ cursor: active != null ? 'pointer' : 'default', touchAction: 'pan-y' }}
      onPointerMove={(e) => {
        if (e.pointerType !== 'mouse') return;
        setMouse(true);
        const svg = e.currentTarget.ownerSVGElement;
        if (svg) setActive(indexAt(e.clientX, svg.getBoundingClientRect()));
      }}
      onPointerLeave={(e) => e.pointerType === 'mouse' && setActive(null)}
      onClick={(e) => {
        const svg = e.currentTarget.ownerSVGElement;
        if (!svg) return;
        const i = indexAt(e.clientX, svg.getBoundingClientRect());
        if (i == null) return;
        if (i === active) navigate(`/day/${dates[i]}`);
        else {
          setMouse(false);
          setActive(i);
        }
      }}
    />
  );

  const highlight =
    active != null ? (
      <rect x={scale.x0 + scale.step * active} y={top} width={Math.max(1, scale.step)} height={Math.max(0, bottom - top)} fill="#f3f4f6" />
    ) : null;

  const hint = mouse ? 'Click to open the day' : 'Tap again to open the day';
  return { active, overlay, highlight, hint };
}
