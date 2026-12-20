import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { InfoIcon } from '../ui/icons';
import { METRIC_INFO, type RatingKey } from '../../utils/metricInfo';
import { SCALE_COLOURS, scaleTextColour } from '../../theme';

/** An (i) button beside a rating that explains what each number means. */
export function MetricInfoButton({ metric }: { metric: RatingKey }) {
  const [open, setOpen] = useState(false);
  const info = METRIC_INFO[metric];

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
        className="inline-flex p-1 -m-1 text-gray-400 hover:text-jade-600 rounded"
        aria-label={`What the ${info.label.toLowerCase()} numbers mean`}
      >
        <InfoIcon className="w-4 h-4" />
      </button>
      {open &&
        createPortal(
          <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center" role="dialog" aria-modal="true" aria-label={info.label}>
            <div className="absolute inset-0 bg-black/25" onClick={() => setOpen(false)} />
            <div className="relative w-full sm:max-w-sm bg-white rounded-t-2xl sm:rounded-2xl shadow-xl p-5 pb-6">
              <h3 className="text-[15px] font-semibold text-gray-900">{info.label} · what the numbers mean</h3>
              <p className="mt-2 text-sm text-gray-600 leading-relaxed">{info.summary}</p>
              <ol className="mt-3 space-y-1.5">
                {info.anchors.map((text, i) => (
                  <li key={text} className="flex items-center gap-2.5 text-sm text-gray-800">
                    <span
                      className="w-7 h-7 flex-none rounded-md flex items-center justify-center text-[13px] font-semibold"
                      style={{ backgroundColor: SCALE_COLOURS[i], color: scaleTextColour(i + 1) }}
                    >
                      {i + 1}
                    </span>
                    {text}
                  </li>
                ))}
              </ol>
              <div className="mt-4 flex justify-end">
                <button type="button" onClick={() => setOpen(false)} className="px-4 py-2 text-sm font-medium text-white bg-jade-600 rounded-lg hover:bg-jade-700">
                  Got it
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
