import { AWAKE_OUTLINE, STAGE_COLOURS } from '../../../theme';
import { useElementWidth } from '../../charts/useElementWidth';
import { formatAwake, formatHM, type NightStages } from './sleepModel';

type StageKey = keyof NightStages;

const LABELS: Record<StageKey, string> = { deep: 'Deep', light: 'Light', rem: 'REM', awake: 'Awake' };

/** A legend swatch for a stage: filled for sleep stages, an outline for awake. */
export function StageSwatch({ stage }: { stage: StageKey }) {
  const style =
    stage === 'awake' ? { backgroundColor: '#fff', border: `1px solid ${AWAKE_OUTLINE}` } : { backgroundColor: STAGE_COLOURS[stage] };
  return <span className="inline-block w-2.5 h-2.5 rounded-[3px] flex-none" style={style} aria-hidden="true" />;
}

/** Deep · Light · REM · Awake, optionally with each stage's minutes. */
export function StageLegend({ stages, spread = false }: { stages?: NightStages; spread?: boolean }) {
  const keys: StageKey[] = stages?.awake == null && stages ? ['deep', 'light', 'rem'] : ['deep', 'light', 'rem', 'awake'];
  return (
    <div className={`flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-gray-600 ${spread ? 'justify-between' : ''}`}>
      {keys.map((k) => {
        const v = stages?.[k];
        return (
          <span key={k} className="inline-flex items-center gap-1.5">
            <StageSwatch stage={k} />
            {LABELS[k]}
            {v != null && <span className="tabular-nums">{k === 'awake' ? formatAwake(v) : formatHM(v)}</span>}
          </span>
        );
      })}
    </div>
  );
}

/** One night's stages as a single horizontal bar: deep, light, REM, then awake as an outline. */
export function StageBar({ stages }: { stages: NightStages }) {
  const { ref, width } = useElementWidth<HTMLDivElement>(320);
  const parts: Array<[StageKey, number]> = [
    ['deep', stages.deep],
    ['light', stages.light],
    ['rem', stages.rem],
    ['awake', stages.awake ?? 0],
  ];
  const total = parts.reduce((a, [, v]) => a + v, 0);
  let x = 0;
  return (
    <div ref={ref} className="w-full">
      <svg width={width} height={16} role="img" aria-label="Minutes in each sleep stage last night">
        {total > 0 &&
          parts.map(([k, v]) => {
            const w = (v / total) * width;
            const rect = (
              <rect
                key={k}
                x={x + 0.5}
                y={0.5}
                width={Math.max(0, w - 3)}
                height={15}
                rx={3}
                fill={k === 'awake' ? '#fff' : STAGE_COLOURS[k]}
                stroke={k === 'awake' ? AWAKE_OUTLINE : undefined}
              >
                <title>{`${LABELS[k]} ${k === 'awake' ? formatAwake(v) : formatHM(v)}`}</title>
              </rect>
            );
            x += w;
            return w > 0 ? rect : null;
          })}
      </svg>
    </div>
  );
}
