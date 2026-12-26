import { useState, useEffect, useRef } from "react";
import { MetricsSlider } from "./MetricsSlider";
import { SleepRefreshButton } from "./sleep/SleepRefreshButton";
import { TimeInput12h } from "../ui/TimeInput12h";
import { useSleepRefresh } from "../../hooks/useSleepRefresh";
import { getPreviousDay } from "../../utils/dateFormatting";
import type { DailyMetrics } from "../../types/metrics";
import {
  asleepByDateFor,
  buildMetricsPayload,
  localDateTimeToIso,
  type NapFormEntry,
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

// Format Date to YYYY-MM-DD string
function formatDateString(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatTimeString(date: Date): string {
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

/** Form values for a saved time, or an empty time on `defaultDate`. */
function timeFields(iso: string | null | undefined, defaultDate: string): { date: string; time: string } {
  if (!iso) return { date: defaultDate, time: "" };
  const saved = new Date(iso);
  return { date: formatDateString(saved), time: formatTimeString(saved) };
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
  date: string;
  time: string;
  onDateChange: (date: string) => void;
  onTimeChange: (time: string) => void;
  onClear: () => void;
  /** The value was filled from Fitbit: tag it, and offer no Clear (an empty save keeps Fitbit's value). */
  fromFitbit?: boolean;
}

function FitbitTag() {
  return (
    <span
      className="ml-2 rounded bg-jade-50 px-1.5 py-0.5 text-[11px] font-medium text-jade-700"
      title="Filled from Fitbit. Type a different time to replace it."
    >
      Fitbit
    </span>
  );
}

function TimeField({
  label,
  date,
  time,
  onDateChange,
  onTimeChange,
  onClear,
  fromFitbit = false,
}: TimeFieldProps) {
  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <label className="block text-sm font-medium text-gray-700">
          {label}
          {fromFitbit && <FitbitTag />}
        </label>
        {time && !fromFitbit && (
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
  const [naps, setNaps] = useState<NapFormEntry[]>([]);
  const [saveError, setSaveError] = useState<string | null>(null);

  const showSleepTimes = (source: DailyMetrics | null) => {
    // Without a saved time: the evening before for falling asleep, the page's day for the rest
    const asleepBy = timeFields(source?.asleep_by, getPreviousDay(date));
    setAsleepByDate(asleepBy.date);
    setAsleepByTime(asleepBy.time);
    const awokeAt = timeFields(source?.awoke_at, date);
    setAwokeAtDate(awokeAt.date);
    setAwokeAtTime(awokeAt.time);
    const outOfBedAt = timeFields(source?.out_of_bed_at, date);
    setOutOfBedAtDate(outOfBedAt.date);
    setOutOfBedAtTime(outOfBedAt.time);
  };

  const showNaps = (source: DailyMetrics | null) => {
    setNaps(
      (source?.naps ?? []).map((nap, i) => ({
        id: `nap-${i}-${nap.asleep_at}`,
        asleepAtTime: formatTimeString(new Date(nap.asleep_at)),
        awokeAtTime: formatTimeString(new Date(nap.awoke_at)),
        quality: nap.quality,
      })),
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

    showSleepTimes(metrics);
    if (sleepOnly) {
      if (metrics?.field_sources?.naps === "google") showNaps(metrics);
      return;
    }
    showNaps(metrics);
    setSleepQuality(metrics?.sleep_quality ?? null);
    setPaidProductivity(metrics?.paid_productivity ?? null);
    setPersonalProductivity(metrics?.personal_productivity ?? null);
    setPhysicalActivity(metrics?.physical_activity ?? null);
    setOverallMood(metrics?.overall_mood ?? null);
    setMoodVolatility(metrics?.mood_volatility ?? null);
    setCurrentPage(1);
    setSaveError(null);
    // showSleepTimes and showNaps depend only on date
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, date, metrics]);

  // Entering a bedtime picks its date (before 15:00 → this day, else the evening before); the date stays editable.
  const handleAsleepByTimeChange = (time: string) => {
    setAsleepByTime(time);
    if (time) setAsleepByDate(asleepByDateFor({ pageDate: date, time }));
  };

  // Calculate sleep duration
  const asleepByIso = localDateTimeToIso(asleepByDate, asleepByTime);
  const awokeAtIso = localDateTimeToIso(awokeAtDate, awokeAtTime);
  const sleepDuration = calculateSleepDuration(asleepByIso, awokeAtIso);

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
    const updatedMetrics: DailyMetrics = buildMetricsPayload({
      date,
      threadId: metrics?.thread_id,
      form: {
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
                    label="Asleep By"
                    fromFitbit={metrics?.field_sources?.asleep_by === 'google'}
                    date={asleepByDate}
                    time={asleepByTime}
                    onDateChange={setAsleepByDate}
                    onTimeChange={handleAsleepByTimeChange}
                    onClear={() => {
                      setAsleepByTime("");
                      setAsleepByDate(getPreviousDay(date));
                    }}
                  />

                  <TimeField
                    label="Awake At"
                    fromFitbit={metrics?.field_sources?.awoke_at === 'google'}
                    date={awokeAtDate}
                    time={awokeAtTime}
                    onDateChange={setAwokeAtDate}
                    onTimeChange={setAwokeAtTime}
                    onClear={() => {
                      setAwokeAtTime("");
                      setAwokeAtDate(date);
                    }}
                  />

                  <TimeField
                    label="Out of bed by"
                    fromFitbit={metrics?.field_sources?.out_of_bed_at === 'google'}
                    date={outOfBedAtDate}
                    time={outOfBedAtTime}
                    onDateChange={setOutOfBedAtDate}
                    onTimeChange={setOutOfBedAtTime}
                    onClear={() => {
                      setOutOfBedAtTime("");
                      setOutOfBedAtDate(date);
                    }}
                  />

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
                        {metrics?.field_sources?.naps === 'google' && <FitbitTag />}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setNaps((prev) => [
                            ...prev,
                            {
                              id: `nap-${Date.now()}-${prev.length}`,
                              asleepAtTime: "14:00",
                              awokeAtTime: "14:30",
                              quality: null,
                            },
                          ])
                        }
                        className="min-h-[36px] px-3 text-sm text-jade-600 hover:text-jade-800"
                      >
                        Add nap
                      </button>
                    </div>
                    {naps.map((nap) => (
                      <div
                        key={nap.id}
                        className="mt-3 p-3 border border-gray-200 rounded-md space-y-2 bg-gray-50"
                      >
                        <div className="flex justify-between items-center">
                          <span className="text-xs font-medium text-gray-600">
                            Nap
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setNaps((prev) =>
                                prev.filter((n) => n.id !== nap.id),
                              )
                            }
                            className="min-h-[36px] px-3 text-sm text-red-600 border border-red-200 rounded-md hover:bg-red-50"
                          >
                            Remove
                          </button>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-xs text-gray-500">
                              Asleep at
                            </label>
                            <TimeInput12h
                              value={nap.asleepAtTime}
                              onChange={(asleepAtTime) =>
                                setNaps((prev) =>
                                  prev.map((n) =>
                                    n.id === nap.id ? { ...n, asleepAtTime } : n,
                                  ),
                                )
                              }
                              className="text-sm"
                            />
                          </div>
                          <div>
                            <label className="block text-xs text-gray-500">
                              Awake by
                            </label>
                            <TimeInput12h
                              value={nap.awokeAtTime}
                              onChange={(awokeAtTime) =>
                                setNaps((prev) =>
                                  prev.map((n) =>
                                    n.id === nap.id ? { ...n, awokeAtTime } : n,
                                  ),
                                )
                              }
                              className="text-sm"
                            />
                          </div>
                        </div>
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
                      </div>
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
