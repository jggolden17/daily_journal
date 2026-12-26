import { scaleColour, scaleTextColour } from '../../../theme';
import { MetricInfoButton } from '../MetricInfoButton';
import { StageBar, StageLegend } from './StageBar';
import { formatAwake, formatClock, formatDiff, formatHM, nightStages, type LastNight } from './sleepModel';

/** Last night: hours asleep, times, the quality score, the difference from your 30-night median and, with Fitbit, the stages. */
export function LastNightCard({ last, healthEnabled }: { last: LastNight; healthEnabled: boolean }) {
  const { day, diffFromMedian, medianHours } = last;
  const quality = day.metrics?.sleep_quality ?? null;
  const stages = healthEnabled ? nightStages(day) : null;

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4 sm:p-5 sm:grid sm:grid-cols-2 sm:gap-8">
      <div>
        <div className="flex items-baseline gap-1.5">
          <span className="text-[30px] leading-none font-semibold text-gray-900 tabular-nums">
            {day.hoursAsleep != null ? formatHM(day.hoursAsleep * 60) : '—'}
          </span>
          <span className="text-sm text-gray-500">asleep</span>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-gray-600">
          {day.toBed && <span className="tabular-nums">To bed {formatClock(day.toBed.start)} ·</span>}
          {day.window ? (
            <span className="tabular-nums">
              {formatClock(day.window.start)} → {formatClock(day.window.end)}
            </span>
          ) : (
            <span>Sleep times not logged</span>
          )}
          {day.awake.map((p) => (
            <span key={p.start} className="tabular-nums">
              · awake {formatClock(p.start)}–{formatClock(p.end)}
            </span>
          ))}
          {stages?.awake != null && <span>· {formatAwake(stages.awake)} awake in all</span>}
          <span>·</span>
          {quality != null ? (
            <span className="inline-flex items-center gap-1.5">
              <span
                className="inline-flex items-center justify-center min-w-[34px] h-6 px-1.5 rounded-md text-[13px] font-semibold tabular-nums"
                style={{ backgroundColor: scaleColour(quality), color: scaleTextColour(quality) }}
              >
                {quality}/7
              </span>
              <MetricInfoButton metric="sleep_quality" />
            </span>
          ) : (
            <span className="text-gray-500">not rated</span>
          )}
        </div>
        {diffFromMedian != null && medianHours != null && (
          <div className="mt-1 text-sm text-gray-600 tabular-nums">
            {formatDiff(diffFromMedian)} vs your 30-night median ({formatHM(medianHours * 60)})
          </div>
        )}
      </div>
      {stages && (
        <div className="mt-4 sm:mt-1 space-y-2.5">
          <StageBar stages={stages} />
          <StageLegend stages={stages} spread />
          <p className="text-xs text-gray-400">Stage timeline through the night: coming later</p>
        </div>
      )}
    </div>
  );
}
