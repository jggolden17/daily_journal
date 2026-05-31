import { useState, useEffect, useRef } from "react";
import { MetricsSlider } from "./MetricsSlider";
import { getPreviousDay } from "../../utils/dateFormatting";
import type { DailyMetrics, Nap } from "../../types/metrics";

/** Form state for one nap (time only; date is always the thread date). */
interface NapFormEntry {
  id: string;
  asleepAtTime: string;
  awokeAtTime: string;
  quality: number | null;
}

interface MetricsPopupProps {
  isOpen: boolean;
  onClose: () => void;
  date: string; // YYYY-MM-DD format - the date of the page
  metrics: DailyMetrics | null;
  loading: boolean;
  saving: boolean;
  onSave: (metrics: DailyMetrics) => Promise<DailyMetrics>;
  onSaveComplete?: (savedMetrics: DailyMetrics) => void;
}

type Page = 1 | 2 | 3;

// Parse local date string (YYYY-MM-DD) to Date object
function parseLocalDate(dateStr: string): Date {
  const [year, month, day] = dateStr.split("-").map(Number);
  return new Date(year, month - 1, day);
}

// Format Date to YYYY-MM-DD string
function formatDateString(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

// Convert datetime-local format to ISO string
function dateTimeLocalToIso(dateTimeLocal: string): string | null {
  if (!dateTimeLocal) return null;
  const date = new Date(dateTimeLocal);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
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

export function MetricsPopup({
  isOpen,
  onClose,
  date,
  metrics,
  loading,
  saving,
  onSave,
  onSaveComplete,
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
  const [naps, setNaps] = useState<NapFormEntry[]>([]);

  // Initialize form from metrics when popup opens or metrics change
  useEffect(() => {
    if (!isOpen) return;

    // Set defaults
    const previousDay = getPreviousDay(date);
    const pageDate = date; // Use the date of the current day-page

    // Initialize asleep_by: default to previous day, or use existing value
    if (metrics?.asleep_by) {
      const asleepBy = new Date(metrics.asleep_by);
      setAsleepByDate(formatDateString(asleepBy));
      setAsleepByTime(
        `${String(asleepBy.getHours()).padStart(2, "0")}:${String(asleepBy.getMinutes()).padStart(2, "0")}`,
      );
    } else {
      setAsleepByDate(previousDay);
      setAsleepByTime("");
    }

    // Initialize awoke_at: default to page date, or use existing value
    if (metrics?.awoke_at) {
      const awokeAt = new Date(metrics.awoke_at);
      setAwokeAtDate(formatDateString(awokeAt));
      setAwokeAtTime(
        `${String(awokeAt.getHours()).padStart(2, "0")}:${String(awokeAt.getMinutes()).padStart(2, "0")}`,
      );
    } else {
      setAwokeAtDate(pageDate);
      setAwokeAtTime("");
    }

    // Initialize out_of_bed_at: default to awoke at if it exists, otherwise use page date
    if (metrics?.out_of_bed_at) {
      const outOfBedAt = new Date(metrics.out_of_bed_at);
      setOutOfBedAtDate(formatDateString(outOfBedAt));
      setOutOfBedAtTime(
        `${String(outOfBedAt.getHours()).padStart(2, "0")}:${String(outOfBedAt.getMinutes()).padStart(2, "0")}`,
      );
    } else if (metrics?.awoke_at) {
      const awokeAt = new Date(metrics.awoke_at);
      setOutOfBedAtDate(formatDateString(awokeAt));
      setOutOfBedAtTime(
        `${String(awokeAt.getHours()).padStart(2, "0")}:${String(awokeAt.getMinutes()).padStart(2, "0")}`,
      );
    } else {
      setOutOfBedAtDate(pageDate);
      setOutOfBedAtTime("");
    }

    setSleepQuality(metrics?.sleep_quality ?? null);
    setPaidProductivity(metrics?.paid_productivity ?? null);
    setPersonalProductivity(metrics?.personal_productivity ?? null);
    setPhysicalActivity(metrics?.physical_activity ?? null);
    setOverallMood(metrics?.overall_mood ?? null);
    if (metrics?.naps && metrics.naps.length > 0) {
      setNaps(
        metrics.naps.map((nap, i) => {
          const asleep = new Date(nap.asleep_at);
          const awoke = new Date(nap.awoke_at);
          return {
            id: `nap-${i}-${nap.asleep_at}`,
            asleepAtTime: `${String(asleep.getHours()).padStart(2, "0")}:${String(asleep.getMinutes()).padStart(2, "0")}`,
            awokeAtTime: `${String(awoke.getHours()).padStart(2, "0")}:${String(awoke.getMinutes()).padStart(2, "0")}`,
            quality: nap.quality,
          };
        }),
      );
    } else {
      setNaps([]);
    }
    setCurrentPage(1);
  }, [isOpen, date, metrics]);

  // Auto-adjust asleep_by date if time is between midnight and 10am
  useEffect(() => {
    if (!asleepByTime) return;
    const [hours] = asleepByTime.split(":").map(Number);
    if (hours >= 0 && hours < 10) {
      // If time is between midnight and 10am, update date to page date
      const pageDate = formatDateString(parseLocalDate(date));
      if (asleepByDate !== pageDate) {
        setAsleepByDate(pageDate);
      }
    }
  }, [asleepByTime, asleepByDate, date]);

  // Auto-update out_of_bed_at when awoke_at changes
  useEffect(() => {
    if (awokeAtDate && awokeAtTime) {
      const isOutOfBedEmpty = !outOfBedAtDate || !outOfBedAtTime;
      if (isOutOfBedEmpty) {
        setOutOfBedAtDate(awokeAtDate);
        setOutOfBedAtTime(awokeAtTime);
      }
    }
  }, [awokeAtDate, awokeAtTime]);

  // Calculate sleep duration
  const asleepByIso = dateTimeLocalToIso(
    asleepByDate && asleepByTime ? `${asleepByDate}T${asleepByTime}` : "",
  );
  const awokeAtIso = dateTimeLocalToIso(
    awokeAtDate && awokeAtTime ? `${awokeAtDate}T${awokeAtTime}` : "",
  );
  const outOfBedAtIso = dateTimeLocalToIso(
    outOfBedAtDate && outOfBedAtTime
      ? `${outOfBedAtDate}T${outOfBedAtTime}`
      : "",
  );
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

  const handleSave = async () => {
    const napsPayload: Nap[] = naps
      .map((nap) => {
        const asleepIso = dateTimeLocalToIso(`${date}T${nap.asleepAtTime}`);
        const awokeIso = dateTimeLocalToIso(`${date}T${nap.awokeAtTime}`);
        const q = nap.quality ?? 4;
        if (!asleepIso || !awokeIso) return null;
        return { asleep_at: asleepIso, awoke_at: awokeIso, quality: q };
      })
      .filter((n): n is Nap => n !== null);

    const updatedMetrics: DailyMetrics = {
      date,
      thread_id: metrics?.thread_id,
      asleep_by: asleepByIso,
      awoke_at: awokeAtIso,
      out_of_bed_at: outOfBedAtIso,
      sleep_quality: sleepQuality,
      paid_productivity: paidProductivity,
      personal_productivity: personalProductivity,
      physical_activity: physicalActivity,
      overall_mood: overallMood,
      naps: napsPayload.length > 0 ? napsPayload : null,
    };

    try {
      const saved = await onSave(updatedMetrics);
      onClose();
      // Call onSaveComplete callback if provided
      if (onSaveComplete) {
        onSaveComplete(saved);
      }
    } catch (error) {
      console.error("Failed to save metrics:", error);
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

      {/* Popup */}
      <div
        ref={popupRef}
        className="fixed z-50 bg-white rounded-lg shadow-lg p-6 max-w-md w-full mx-auto"
        style={{
          top: "50%",
          left: "50%",
          transform: "translate(-50%, -50%)",
          maxHeight: "90vh",
          overflowY: "auto",
        }}
      >
        {loading ? (
          <div className="text-center p-8 text-gray-500">
            Loading metrics...
          </div>
        ) : (
          <>
            {/* Page 1: Sleep */}
            {currentPage === 1 && (
              <div className="space-y-6">
                <h2 className="text-xl font-semibold mb-4">Sleep</h2>

                {/* Asleep By */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Asleep By
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="date"
                      value={asleepByDate}
                      onChange={(e) => setAsleepByDate(e.target.value)}
                      className="flex-1 px-3 py-2 border border-gray-300 rounded-md"
                    />
                    <input
                      type="time"
                      value={asleepByTime}
                      onChange={(e) => setAsleepByTime(e.target.value)}
                      className="flex-1 px-3 py-2 border border-gray-300 rounded-md"
                    />
                  </div>
                </div>

                {/* Awake At */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Awake At
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="date"
                      value={awokeAtDate}
                      onChange={(e) => setAwokeAtDate(e.target.value)}
                      className="flex-1 px-3 py-2 border border-gray-300 rounded-md"
                    />
                    <input
                      type="time"
                      value={awokeAtTime}
                      onChange={(e) => setAwokeAtTime(e.target.value)}
                      className="flex-1 px-3 py-2 border border-gray-300 rounded-md"
                    />
                  </div>
                </div>

                {/* Out of bed by */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Out of bed by
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="date"
                      value={outOfBedAtDate}
                      onChange={(e) => setOutOfBedAtDate(e.target.value)}
                      className="flex-1 px-3 py-2 border border-gray-300 rounded-md"
                    />
                    <input
                      type="time"
                      value={outOfBedAtTime}
                      onChange={(e) => setOutOfBedAtTime(e.target.value)}
                      className="flex-1 px-3 py-2 border border-gray-300 rounded-md"
                    />
                  </div>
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
                </div>

                {/* Sleep Quality */}
                <MetricsSlider
                  value={sleepQuality}
                  onChange={setSleepQuality}
                  label="Sleep Quality"
                />

                {/* Naps */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm font-medium text-gray-700">
                      Naps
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
                            quality: 4,
                          },
                        ])
                      }
                      className="text-sm text-blue-600 hover:text-blue-800"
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
                          className="text-xs text-red-600 hover:text-red-800"
                        >
                          Remove
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-xs text-gray-500">
                            Asleep at
                          </label>
                          <input
                            type="time"
                            value={nap.asleepAtTime}
                            onChange={(e) =>
                              setNaps((prev) =>
                                prev.map((n) =>
                                  n.id === nap.id
                                    ? { ...n, asleepAtTime: e.target.value }
                                    : n,
                                ),
                              )
                            }
                            className="w-full px-2 py-1.5 text-sm border border-gray-300 rounded"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-gray-500">
                            Awake by
                          </label>
                          <input
                            type="time"
                            value={nap.awokeAtTime}
                            onChange={(e) =>
                              setNaps((prev) =>
                                prev.map((n) =>
                                  n.id === nap.id
                                    ? { ...n, awokeAtTime: e.target.value }
                                    : n,
                                ),
                              )
                            }
                            className="w-full px-2 py-1.5 text-sm border border-gray-300 rounded"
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
                        label="Quality"
                      />
                    </div>
                  ))}
                </div>

                <div className="flex justify-end pt-4">
                  <button
                    onClick={handleNext}
                    className="px-6 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 transition-colors"
                    type="button"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}

            {/* Page 2: Productivity */}
            {currentPage === 2 && (
              <div className="space-y-6">
                <h2 className="text-xl font-semibold mb-4">Productivity</h2>

                <MetricsSlider
                  value={paidProductivity}
                  onChange={setPaidProductivity}
                  label="Paid"
                />

                <MetricsSlider
                  value={personalProductivity}
                  onChange={setPersonalProductivity}
                  label="Personal"
                />

                <div className="flex justify-between pt-4">
                  <button
                    onClick={handleBack}
                    className="px-6 py-2 border border-gray-300 rounded-md hover:bg-gray-100 transition-colors"
                    type="button"
                  >
                    Back
                  </button>
                  <button
                    onClick={handleNext}
                    className="px-6 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 transition-colors"
                    type="button"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}

            {/* Page 3: Activity & Mood */}
            {currentPage === 3 && (
              <div className="space-y-6">
                <h2 className="text-xl font-semibold mb-4">Activity & Mood</h2>

                <MetricsSlider
                  value={physicalActivity}
                  onChange={setPhysicalActivity}
                  label="Physical Activity"
                />

                <MetricsSlider
                  value={overallMood}
                  onChange={setOverallMood}
                  label="Overall Mood"
                />

                <div className="flex justify-between pt-4">
                  <button
                    onClick={handleBack}
                    className="px-6 py-2 border border-gray-300 rounded-md hover:bg-gray-100 transition-colors"
                    type="button"
                  >
                    Back
                  </button>
                  <button
                    onClick={handleSave}
                    disabled={saving}
                    className="px-6 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    type="button"
                  >
                    {saving ? "Saving..." : "Save"}
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}
