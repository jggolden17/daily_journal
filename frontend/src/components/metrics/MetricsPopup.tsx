import { useState, useEffect, useRef } from "react";
import { MetricsSlider } from "./MetricsSlider";
import { SleepRefreshButton } from "./sleep/SleepRefreshButton";
import { TimeInput12h } from "../ui/TimeInput12h";
import { useSleepRefresh } from "../../hooks/useSleepRefresh";
import { getPreviousDay } from "../../utils/dateFormatting";
import { awakeHours, gotUp, joinableNap, stayedInBed, type NightParts } from "../../utils/awakePeriods";
import { clockIn, HOME_ZONE, instantAt, zoneOf } from "../../utils/dayZone";
import { importedFrom, type DailyMetrics } from "../../types/metrics";
import { formatAwake } from "./sleep/sleepModel";
import { DayTimeZone } from "./sleep/DayTimeZone";
import { BedChoice, SpellEditor } from "./sleep/SpellEditor";
import {
  asleepByDateFor,
  awakeFrom,
  nightProblem,
  buildMetricsPayload,
  napsFrom,
  rezone,
  spellEntry,
  type SpellFormEntry,
} from "./metricsPopupPayload";

interface MetricsPopupProps {
  isOpen: boolean;
  onClose: () => void;
  date: string; // YYYY-MM-DD format - the date of the page
  metrics: DailyMetrics | null;
  loading: boolean;
  saving: boolean;
  onSave: (metrics: DailyMetrics) => Promise<DailyMetrics>;
  onSaveComplete?: (savedMetrics: DailyMetrics) => void;
  /** Sleep times changed on the server: read `metrics` again, without setting `loading`. */
  onSleepRefetched: () => Promise<void>;
}

type Page = 1 | 2 | 3;

/** Form values for a saved time, or an empty time on `defaultDate`. */
function timeFields(iso: string | null | undefined, defaultDate: string, zone: string): { date: string; time: string } {
  return (iso && clockIn(iso, zone)) || { date: defaultDate, time: "" };
}

/** Whether two times are the same to the minute, which is all the form shows. */
function sameMinute(a: string | null | undefined, b: string | null | undefined): boolean {
  const minute = (iso: string) => Math.floor(new Date(iso).getTime() / 60_000);
  return a && b ? minute(a) === minute(b) : !a && !b;
}

// Calculate sleep duration in hours
function calculateSleepDuration(
  asleepBy: string | null,
  awokeAt: string | null,
): number | null {
  if (!asleepBy || !awokeAt) return null;
  const asleep = new Date(asleepBy);
  const awoke = new Date(awokeAt);
  if (Number.isNaN(asleep.getTime()) || Number.isNaN(awoke.getTime()))
    return null;
  const diffMs = awoke.getTime() - asleep.getTime();
  const diffHours = diffMs / (1000 * 60 * 60);
  return diffHours;
}

const PAGE_TITLES: Record<Page, string> = {
  1: "Sleep",
  2: "Productivity",
  3: "Activity & Mood",
};

interface TimeFieldProps {
  label: string;
  /** Said below the label, for a field that needs explaining. */
  hint?: string;
  date: string;
  time: string;
  onDateChange: (date: string) => void;
  onTimeChange: (time: string) => void;
  onClear: () => void;
  /** The device the saved value came from: offer no Clear, as an empty save keeps the imported value. */
  device?: string | null;
  /** The form no longer shows the saved value, so it is not the device's. */
  edited?: boolean;
}

function DeviceTag({ device }: { device: string }) {
  return (
    <span
      className="ml-2 rounded bg-jade-50 px-1.5 py-0.5 text-[11px] font-medium text-jade-700"
      title={`Filled from ${device}. Type a different time to replace it.`}
    >
      {device}
    </span>
  );
}

function TimeField({
  label,
  hint,
  date,
  time,
  onDateChange,
  onTimeChange,
  onClear,
  device = null,
  edited = false,
}: TimeFieldProps) {
  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <label className="block text-sm font-medium text-gray-700">
          {label}
          {device && !edited && <DeviceTag device={device} />}
        </label>
        {time && !device && (
          <button
            type="button"
            onClick={onClear}
            aria-label={`Clear ${label}`}
            className="min-h-[36px] px-3 text-sm text-gray-600 border border-gray-300 rounded-md hover:bg-gray-100"
          >
            Clear
          </button>
        )}
      </div>
      {hint && <p className="-mt-0.5 mb-1.5 text-xs text-gray-500">{hint}</p>}
      <div className="flex gap-2">
        <input
          type="date"
          value={date}
          onChange={(e) => onDateChange(e.target.value)}
          aria-label={`${label} date`}
          className="flex-1 min-w-0 px-3 py-2 border border-gray-300 rounded-md"
        />
        <TimeInput12h value={time} onChange={onTimeChange} />
      </div>
    </div>
  );
}

export function MetricsPopup({
  isOpen,
  onClose,
  date,
  metrics,
  loading,
  saving,
  onSave,
  onSaveComplete,
  onSleepRefetched,
}: MetricsPopupProps) {
  const [currentPage, setCurrentPage] = useState<Page>(1);
  const popupRef = useRef<HTMLDivElement>(null);

  // Form state
  const [toBedDate, setToBedDate] = useState<string>("");
  const [toBedTime, setToBedTime] = useState<string>("");
  const [asleepByDate, setAsleepByDate] = useState<string>("");
  const [asleepByTime, setAsleepByTime] = useState<string>("");
  const [awokeAtDate, setAwokeAtDate] = useState<string>("");
  const [awokeAtTime, setAwokeAtTime] = useState<string>("");
  const [outOfBedAtDate, setOutOfBedAtDate] = useState<string>("");
  const [outOfBedAtTime, setOutOfBedAtTime] = useState<string>("");
  const [sleepQuality, setSleepQuality] = useState<number | null>(null);
  const [paidProductivity, setPaidProductivity] = useState<number | null>(null);
  const [personalProductivity, setPersonalProductivity] = useState<
    number | null
  >(null);
  const [physicalActivity, setPhysicalActivity] = useState<number | null>(null);
  const [overallMood, setOverallMood] = useState<number | null>(null);
  const [moodVolatility, setMoodVolatility] = useState<number | null>(null);
  const [naps, setNaps] = useState<SpellFormEntry[]>([]);
  const [awake, setAwake] = useState<SpellFormEntry[]>([]);
  const [timezone, setTimezone] = useState<string | null>(null);
  const zone = timezone ?? HOME_ZONE;
  // Times typed since the form was filled ("bed", "asleep", "awoke", "up", "<spell id>.from"/".to"): what a clock said where
  // the user was, so they keep their reading when the day's zone changes. The rest are fixed moments and move.
  const typedRef = useRef(new Set<string>());
  const [saveError, setSaveError] = useState<string | null>(null);

  const showSleepTimes = (source: DailyMetrics | null) => {
    // Without a saved time: the evening before for falling asleep, the page's day for the rest
    const toBed = timeFields(source?.went_to_bed_at, getPreviousDay(date), zoneOf(source));
    setToBedDate(toBed.date);
    setToBedTime(toBed.time);
    const asleepBy = timeFields(source?.asleep_by, getPreviousDay(date), zoneOf(source));
    setAsleepByDate(asleepBy.date);
    setAsleepByTime(asleepBy.time);
    const awokeAt = timeFields(source?.awoke_at, date, zoneOf(source));
    setAwokeAtDate(awokeAt.date);
    setAwokeAtTime(awokeAt.time);
    const outOfBedAt = timeFields(source?.out_of_bed_at, date, zoneOf(source));
    setOutOfBedAtDate(outOfBedAt.date);
    setOutOfBedAtTime(outOfBedAt.time);
  };

  const showNaps = (source: DailyMetrics | null) => {
    setNaps(
      (source?.naps ?? []).map((nap, i) =>
        spellEntry(`nap-${i}-${nap.asleep_at}`, nap.asleep_at, nap.awoke_at, zoneOf(source), nap.quality),
      ),
    );
  };

  const showAwake = (source: DailyMetrics | null) => {
    setAwake(
      (source?.awake_periods ?? []).map((p, i) =>
        spellEntry(`awake-${i}-${p.awake_from}`, p.awake_from, p.awake_to, zoneOf(source)),
      ),
    );
  };

  // Set while a re-fetch brings new metrics in, so ratings chosen meanwhile and the step stay as they are.
  const sleepOnlyRef = useRef(false);
  const sleepRefresh = useSleepRefresh(date, async () => {
    sleepOnlyRef.current = true;
    try {
      await onSleepRefetched();
    } catch (error) {
      sleepOnlyRef.current = false;
      throw error;
    }
  });

  // Initialize form from metrics when popup opens or metrics change
  useEffect(() => {
    const sleepOnly = sleepOnlyRef.current;
    sleepOnlyRef.current = false;
    if (!isOpen) return;

    typedRef.current.clear();
    showSleepTimes(metrics);
    if (sleepOnly) {
      if (metrics?.field_sources?.naps !== "manual") showNaps(metrics);
      if (metrics?.field_sources?.awake_periods !== "manual") showAwake(metrics);
      return;
    }
    setTimezone(metrics?.timezone ?? null);
    showAwake(metrics);
    showNaps(metrics);
    setSleepQuality(metrics?.sleep_quality ?? null);
    setPaidProductivity(metrics?.paid_productivity ?? null);
    setPersonalProductivity(metrics?.personal_productivity ?? null);
    setPhysicalActivity(metrics?.physical_activity ?? null);
    setOverallMood(metrics?.overall_mood ?? null);
    setMoodVolatility(metrics?.mood_volatility ?? null);
    setCurrentPage(1);
    setSaveError(null);
    // showSleepTimes, showNaps and showAwake depend only on date
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, date, metrics]);

  // Entering a bedtime picks its date (before 15:00 → this day, else the evening before); the date stays editable.
  const handleAsleepByTimeChange = (time: string) => {
    setAsleepByTime(time);
    if (time) setAsleepByDate(asleepByDateFor({ pageDate: date, time }));
  };

  const handleToBedTimeChange = (time: string) => {
    setToBedTime(time);
    if (time) setToBedDate(asleepByDateFor({ pageDate: date, time }));
  };

  // Calculate sleep duration
  const toBedIso = instantAt(toBedDate, toBedTime, zone);
  const asleepByIso = instantAt(asleepByDate, asleepByTime, zone);
  const minutesToSleep = toBedIso && asleepByIso ? (new Date(asleepByIso).getTime() - new Date(toBedIso).getTime()) / 60_000 : 0;
  const awokeAtIso = instantAt(awokeAtDate, awokeAtTime, zone);
  const inBedAsleep = calculateSleepDuration(asleepByIso, awokeAtIso);
  const awakePeriods = awakeFrom(awake, zone);
  const sleepDuration =
    inBedAsleep !== null && asleepByIso && awokeAtIso ? inBedAsleep - awakeHours(awakePeriods, asleepByIso, awokeAtIso) : null;

  // Only complete spells take part in "stayed in bed / got up"; a half-typed one keeps its place in the form.
  const night: NightParts = {
    awokeAt: awokeAtIso,
    outOfBedAt: instantAt(outOfBedAtDate, outOfBedAtTime, zone),
    awake: awakePeriods,
    naps: napsFrom(naps, zone),
  };
  const spellsComplete = night.awake.length === awake.length && night.naps.length === naps.length;
  const joinable = spellsComplete ? joinableNap(night) : -1;
  const showNight = (next: NightParts) => {
    typedRef.current.clear();
    const awoke = timeFields(next.awokeAt, date, zone);
    setAwokeAtDate(awoke.date);
    setAwokeAtTime(awoke.time);
    const up = timeFields(next.outOfBedAt, date, zone);
    setOutOfBedAtDate(up.date);
    setOutOfBedAtTime(up.time);
    setAwake(next.awake.map((p) => spellEntry(`awake-${p.awake_from}`, p.awake_from, p.awake_to, zone)));
    setNaps(next.naps.map((n) => spellEntry(`nap-${n.asleep_at}`, n.asleep_at, n.awoke_at, zone, n.quality)));
  };

  const changeZone = (next: string | null) => {
    const to = next ?? HOME_ZONE;
    const move = (key: string, clock: { date: string; time: string }) => (typedRef.current.has(key) ? clock : rezone(clock, zone, to));
    const bed = move("bed", { date: toBedDate, time: toBedTime });
    setToBedDate(bed.date);
    setToBedTime(bed.time);
    const asleep = move("asleep", { date: asleepByDate, time: asleepByTime });
    setAsleepByDate(asleep.date);
    setAsleepByTime(asleep.time);
    const awoke = move("awoke", { date: awokeAtDate, time: awokeAtTime });
    setAwokeAtDate(awoke.date);
    setAwokeAtTime(awoke.time);
    const up = move("up", { date: outOfBedAtDate, time: outOfBedAtTime });
    setOutOfBedAtDate(up.date);
    setOutOfBedAtTime(up.time);
    const moveSpell = (e: SpellFormEntry): SpellFormEntry => {
      const start = move(`${e.id}.from`, { date: e.fromDate, time: e.fromTime });
      const end = move(`${e.id}.to`, { date: e.toDate, time: e.toTime });
      return { ...e, fromDate: start.date, fromTime: start.time, toDate: end.date, toTime: end.time };
    };
    setNaps((prev) => prev.map(moveSpell));
    setAwake((prev) => prev.map(moveSpell));
    setTimezone(next);
  };

  const editSpell = (setter: typeof setNaps, id: string, change: Partial<SpellFormEntry>) => {
    if (change.fromTime !== undefined) typedRef.current.add(`${id}.from`);
    if (change.toTime !== undefined) typedRef.current.add(`${id}.to`);
    setter((prev) => prev.map((e) => (e.id === id ? { ...e, ...change } : e)));
  };

  const addSpell = (setter: typeof setNaps, id: string, fromTime: string, toTime: string) => {
    typedRef.current.add(`${id}.from`).add(`${id}.to`);
    setter((prev) => [...prev, { id, fromDate: date, fromTime, toDate: date, toTime, quality: null }]);
  };

  // TimeInput12h reports its value again on blur, so only a different one counts as typed.
  const typing = (key: string, current: string, set: (value: string) => void) => (value: string) => {
    if (value === current) return;
    typedRef.current.add(key);
    set(value);
  };

  // Handle escape key
  useEffect(() => {
    if (!isOpen) return;

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };

    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, [isOpen, onClose]);

  // Handle outside click
  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (
        popupRef.current &&
        !popupRef.current.contains(event.target as Node)
      ) {
        onClose();
      }
    };

    const timeoutId = setTimeout(() => {
      document.addEventListener("mousedown", handleClickOutside);
    }, 100);

    return () => {
      clearTimeout(timeoutId);
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen, onClose]);

  // Saves the whole form from any step; empty fields are sent as null, which clears them.
  const handleSave = async () => {
    const problem = nightProblem({ awake, toBedDate, toBedTime, asleepByDate, asleepByTime, awokeAtDate, awokeAtTime }, zone);
    if (problem) {
      setSaveError(problem);
      return;
    }
    const updatedMetrics: DailyMetrics = buildMetricsPayload({
      date,
      threadId: metrics?.thread_id,
      stored: metrics,
      form: {
        toBedDate,
        toBedTime,
        asleepByDate,
        asleepByTime,
        awokeAtDate,
        awokeAtTime,
        outOfBedAtDate,
        outOfBedAtTime,
        sleepQuality,
        paidProductivity,
        personalProductivity,
        physicalActivity,
        overallMood,
        moodVolatility,
        naps,
        awake,
        timezone,
      },
    });

    setSaveError(null);
    try {
      const saved = await onSave(updatedMetrics);
      onClose();
      if (onSaveComplete) {
        onSaveComplete(saved);
      }
    } catch (error) {
      console.error("Failed to save metrics:", error);
      setSaveError("Couldn't save. Check your connection and try again.");
    }
  };

  const handleNext = () => {
    if (currentPage < 3) {
      setCurrentPage((currentPage + 1) as Page);
    }
  };

  const handleBack = () => {
    if (currentPage > 1) {
      setCurrentPage((currentPage - 1) as Page);
    }
  };

  if (!isOpen) return null;

  return (
    <>
      {/* Backdrop */}
      <div className="fixed inset-0 bg-black bg-opacity-25 z-40" />

      {/* Popup: bottom sheet on phones (controls within thumb reach), centred card from sm up */}
      <div
        ref={popupRef}
        role="dialog"
        aria-modal="true"
        aria-label="Daily metrics"
        className="fixed z-50 inset-x-0 bottom-0 flex flex-col max-h-[90vh] bg-white rounded-t-2xl shadow-lg sm:inset-x-auto sm:bottom-auto sm:top-1/2 sm:left-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2 sm:w-full sm:max-w-md sm:rounded-lg"
      >
        {loading ? (
          <div className="text-center p-8 text-gray-500">
            Loading metrics...
          </div>
        ) : (
          <>
            <div className="flex-1 overflow-y-auto px-6 pt-6 pb-4">
              <div className="flex items-baseline justify-between mb-4">
                <h2 className="text-xl font-semibold">
                  {PAGE_TITLES[currentPage]}
                </h2>
                <span className="text-sm text-gray-500">
                  Step {currentPage} of 3
                </span>
              </div>

              {/* Page 1: Sleep */}
              {currentPage === 1 && (
                <div className="space-y-6">
                  <SleepRefreshButton refresh={sleepRefresh} />

                  <TimeField
                    label="Went to bed"
                    hint="When you started trying to sleep. Optional."
                    device={importedFrom(metrics?.field_sources?.went_to_bed_at)}
                    edited={!sameMinute(toBedIso, metrics?.went_to_bed_at)}
                    date={toBedDate}
                    time={toBedTime}
                    onDateChange={typing("bed", toBedDate, setToBedDate)}
                    onTimeChange={typing("bed", toBedTime, handleToBedTimeChange)}
                    onClear={() => {
                      setToBedTime("");
                      setToBedDate(getPreviousDay(date));
                    }}
                  />

                  <TimeField
                    label="Asleep By"
                    device={importedFrom(metrics?.field_sources?.asleep_by)}
                    edited={!sameMinute(asleepByIso, metrics?.asleep_by)}
                    date={asleepByDate}
                    time={asleepByTime}
                    onDateChange={typing("asleep", asleepByDate, setAsleepByDate)}
                    onTimeChange={typing("asleep", asleepByTime, handleAsleepByTimeChange)}
                    onClear={() => {
                      setAsleepByTime("");
                      setAsleepByDate(getPreviousDay(date));
                    }}
                  />

                  <TimeField
                    label="Awake At"
                    device={importedFrom(metrics?.field_sources?.awoke_at)}
                    edited={!sameMinute(awokeAtIso, metrics?.awoke_at)}
                    date={awokeAtDate}
                    time={awokeAtTime}
                    onDateChange={typing("awoke", awokeAtDate, setAwokeAtDate)}
                    onTimeChange={typing("awoke", awokeAtTime, setAwokeAtTime)}
                    onClear={() => {
                      setAwokeAtTime("");
                      setAwokeAtDate(date);
                    }}
                  />

                  <TimeField
                    label="Out of bed by"
                    device={importedFrom(metrics?.field_sources?.out_of_bed_at)}
                    edited={!sameMinute(night.outOfBedAt, metrics?.out_of_bed_at)}
                    date={outOfBedAtDate}
                    time={outOfBedAtTime}
                    onDateChange={typing("up", outOfBedAtDate, setOutOfBedAtDate)}
                    onTimeChange={typing("up", outOfBedAtTime, setOutOfBedAtTime)}
                    onClear={() => {
                      setOutOfBedAtTime("");
                      setOutOfBedAtDate(date);
                    }}
                  />

                  <DayTimeZone date={date} timezone={timezone} onChange={changeZone} />

                  {/* Awake in the night */}
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium text-gray-700">
                        Awake in the night
                        {importedFrom(metrics?.field_sources?.awake_periods) && awake.length > 0 && (
                          <DeviceTag device={importedFrom(metrics?.field_sources?.awake_periods)!} />
                        )}
                      </span>
                      <button
                        type="button"
                        onClick={() => addSpell(setAwake, `awake-new-${Date.now()}`, "03:00", "03:45")}
                        className="min-h-[36px] px-3 text-sm text-jade-600 hover:text-jade-800"
                      >
                        Add
                      </button>
                    </div>
                    {awake.map((entry, i) => (
                      <SpellEditor
                        key={entry.id}
                        title="Awake"
                        fromLabel="Awake from"
                        toLabel="Asleep again"
                        entry={entry}
                        onFrom={(time) => time !== entry.fromTime && editSpell(setAwake, entry.id, { fromTime: time, fromDate: asleepByDateFor({ pageDate: date, time }) })}
                        onTo={(time) => time !== entry.toTime && editSpell(setAwake, entry.id, { toTime: time, toDate: asleepByDateFor({ pageDate: date, time }) })}
                        onRemove={() => setAwake((prev) => prev.filter((e) => e.id !== entry.id))}
                      >
                        {spellsComplete && awokeAtIso && <BedChoice stayed onChange={() => showNight(gotUp(night, i))} />}
                      </SpellEditor>
                    ))}
                  </div>

                  {/* Sleep Duration */}
                  <div className="text-center py-2">
                    <span className="text-gray-700">
                      Slept for:{" "}
                      <span className="font-semibold">
                        {sleepDuration !== null
                          ? `${sleepDuration.toFixed(1)}`
                          : "--"}{" "}
                        hrs
                      </span>
                    </span>
                    {minutesToSleep > 0 && <p className="text-sm text-gray-500">{formatAwake(minutesToSleep)} to fall asleep</p>}
                  </div>

                  <MetricsSlider
                    value={sleepQuality}
                    onChange={setSleepQuality}
                    onClear={() => setSleepQuality(null)}
                    label="Subjective Sleep Quality"
                    info="sleep_quality"
                  />

                  {/* Naps */}
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-sm font-medium text-gray-700">
                        Naps
                        {importedFrom(metrics?.field_sources?.naps) && (
                          <DeviceTag device={importedFrom(metrics?.field_sources?.naps)!} />
                        )}
                      </span>
                      <button
                        type="button"
                        onClick={() => addSpell(setNaps, `nap-new-${Date.now()}`, "14:00", "14:30")}
                        className="min-h-[36px] px-3 text-sm text-jade-600 hover:text-jade-800"
                      >
                        Add nap
                      </button>
                    </div>
                    {naps.map((nap, i) => (
                      <SpellEditor
                        key={nap.id}
                        title="Nap"
                        fromLabel="Asleep at"
                        toLabel="Awake by"
                        entry={nap}
                        onFrom={(fromTime) => fromTime !== nap.fromTime && editSpell(setNaps, nap.id, { fromTime })}
                        onTo={(toTime) => toTime !== nap.toTime && editSpell(setNaps, nap.id, { toTime })}
                        onRemove={() => setNaps((prev) => prev.filter((n) => n.id !== nap.id))}
                      >
                        {i === joinable && <BedChoice stayed={false} onChange={() => showNight(stayedInBed(night, i))} />}
                        <MetricsSlider
                          value={nap.quality}
                          onChange={(q) =>
                            setNaps((prev) =>
                              prev.map((n) =>
                                n.id === nap.id ? { ...n, quality: q } : n,
                              ),
                            )
                          }
                          onClear={() =>
                            setNaps((prev) =>
                              prev.map((n) =>
                                n.id === nap.id ? { ...n, quality: null } : n,
                              ),
                            )
                          }
                          label="Nap Quality"
                        />
                      </SpellEditor>
                    ))}
                  </div>
                </div>
              )}

              {/* Page 2: Productivity */}
              {currentPage === 2 && (
                <div className="space-y-6">
                  <MetricsSlider
                    value={paidProductivity}
                    onChange={setPaidProductivity}
                    onClear={() => setPaidProductivity(null)}
                    label="Paid"
                    info="paid_productivity"
                  />

                  <MetricsSlider
                    value={personalProductivity}
                    onChange={setPersonalProductivity}
                    onClear={() => setPersonalProductivity(null)}
                    label="Personal"
                    info="personal_productivity"
                  />
                </div>
              )}

              {/* Page 3: Activity & Mood */}
              {currentPage === 3 && (
                <div className="space-y-6">
                  <MetricsSlider
                    value={physicalActivity}
                    onChange={setPhysicalActivity}
                    onClear={() => setPhysicalActivity(null)}
                    label="Physical Activity"
                    info="physical_activity"
                  />

                  <MetricsSlider
                    value={overallMood}
                    onChange={setOverallMood}
                    onClear={() => setOverallMood(null)}
                    label="Overall Mood"
                    info="overall_mood"
                  />

                  <MetricsSlider
                    value={moodVolatility}
                    onChange={setMoodVolatility}
                    onClear={() => setMoodVolatility(null)}
                    label="Mood Volatility"
                    info="mood_volatility"
                  />
                </div>
              )}
            </div>

            {/* Footer: Save (save and close) on every step, Next to move on; Back is a small secondary control */}
            <div className="border-t border-gray-200 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6 sm:pb-4">
              {saveError && (
                <p role="alert" className="mb-2 text-sm text-red-600">
                  {saveError}
                </p>
              )}
              <div className="flex items-center gap-2">
                {currentPage > 1 && (
                  <button
                    onClick={handleBack}
                    className="min-h-[44px] px-2 text-sm text-gray-600 hover:text-gray-900"
                    type="button"
                  >
                    Back
                  </button>
                )}
                <button
                  onClick={handleSave}
                  disabled={saving}
                  className="flex-1 min-h-[44px] px-4 bg-jade-600 text-white rounded-md hover:bg-jade-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  type="button"
                >
                  {saving ? "Saving..." : "Save"}
                </button>
                {currentPage < 3 && (
                  <button
                    onClick={handleNext}
                    className="flex-1 min-h-[44px] px-4 border border-jade-600 text-jade-700 rounded-md hover:bg-jade-50 transition-colors"
                    type="button"
                  >
                    Next
                  </button>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </>
  );
}
