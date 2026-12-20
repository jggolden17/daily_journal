import { useCallback, useEffect, useMemo, useState } from "react";
import { authApi } from "../api/auth";
import { apiClient } from "../api/client";
import { journalApi } from "../api/journal";
import { metricsApi } from "../api/metrics";
import { reflectionsApi } from "../api/reflections";
import type { DailyMetrics, MetricsSummary } from "../types/metrics";
import type {
  ReflectionAvailability,
  ReflectionAvailabilityPeriod,
  ReflectionEntry,
  ReflectionMetrics,
  ReflectionNavigation,
  ReflectionType,
} from "../types/reflections";
import { extractCarryForward, firstLine } from "../utils/reflectionContent";
import { periodVolatility, type PeriodVolatility } from "../utils/periodVolatility";
import { addDays, getMonthStartEnd } from "../utils/reflectionDates";
import type { WrittenReflection } from "../utils/reflectionTimeline";

export function useReflectionAvailability(
  type: ReflectionType,
  startDate: string,
  endDate: string,
) {
  const [availability, setAvailability] =
    useState<ReflectionAvailability | null>(null);
  const [loading, setLoading] = useState(true);

  const loadAvailability = useCallback(async () => {
    if (!startDate || !endDate) {
      setAvailability({
        reflectionType: type,
        startDate,
        endDate,
        periods: [],
      });
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await reflectionsApi.getAvailability(
        type,
        startDate,
        endDate,
      );
      setAvailability(data);
    } catch (error) {
      console.error("Failed to load reflection availability:", error);
      setAvailability({
        reflectionType: type,
        startDate,
        endDate,
        periods: [],
      });
    } finally {
      setLoading(false);
    }
  }, [type, startDate, endDate]);

  useEffect(() => {
    loadAvailability();
  }, [loadAvailability]);

  return {
    availability,
    loading,
    refresh: loadAvailability,
  };
}

export function useReflection(
  type: ReflectionType,
  startDate: string,
  endDate: string,
) {
  const [reflection, setReflection] = useState<ReflectionEntry | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadReflection = useCallback(async () => {
    if (!startDate || !endDate) {
      setReflection(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await reflectionsApi.getReflection(type, startDate, endDate);
      setReflection(data);
    } catch (error) {
      console.error("Failed to load reflection:", error);
      setReflection(null);
    } finally {
      setLoading(false);
    }
  }, [type, startDate, endDate]);

  useEffect(() => {
    loadReflection();
  }, [loadReflection]);

  const saveReflection = useCallback(async (entry: ReflectionEntry) => {
    setSaving(true);
    try {
      const saved = await reflectionsApi.upsertReflection(entry);
      setReflection(saved);
      return saved;
    } finally {
      setSaving(false);
    }
  }, []);

  return {
    reflection,
    loading,
    saving,
    saveReflection,
    refresh: loadReflection,
  };
}

export function useReflectionMetrics(
  type: ReflectionType,
  startDate: string,
  endDate: string,
) {
  const [metrics, setMetrics] = useState<ReflectionMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadMetrics = useCallback(async () => {
    if (!startDate || !endDate) {
      setMetrics(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await reflectionsApi.getMetrics(type, startDate, endDate);
      setMetrics(data);
    } catch (error) {
      console.error("Failed to load reflection metrics:", error);
      setMetrics(null);
    } finally {
      setLoading(false);
    }
  }, [type, startDate, endDate]);

  useEffect(() => {
    loadMetrics();
  }, [loadMetrics]);

  const saveMetrics = useCallback(async (updated: ReflectionMetrics) => {
    setSaving(true);
    try {
      const saved = await reflectionsApi.upsertMetrics(updated);
      setMetrics(saved);
      return saved;
    } finally {
      setSaving(false);
    }
  }, []);

  return {
    metrics,
    loading,
    saving,
    saveMetrics,
    refresh: loadMetrics,
  };
}

export function useReflectionNavigation(
  type: ReflectionType,
  startDate: string,
) {
  const [navigation, setNavigation] = useState<ReflectionNavigation>({});
  const [loading, setLoading] = useState(true);

  const loadNavigation = useCallback(async () => {
    if (!startDate) {
      setNavigation({});
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await reflectionsApi.getNavigation(type, startDate);
      setNavigation(data);
    } catch (error) {
      console.error("Failed to load reflection navigation:", error);
      setNavigation({});
    } finally {
      setLoading(false);
    }
  }, [type, startDate]);

  useEffect(() => {
    loadNavigation();
  }, [loadNavigation]);

  return useMemo(
    () => ({
      navigation,
      loading,
      refresh: loadNavigation,
    }),
    [navigation, loading, loadNavigation],
  );
}

interface ListResponse<T> {
  data: T[];
}

interface ReflectionListRow {
  user_id: string;
  start_date: string;
  end_date: string;
  raw_markdown: string | null;
}

interface ReflectionMetricRow {
  user_id: string;
  start_date: string;
  satisfaction: number | null;
}

// The list endpoints are paginated; one large page holds every reflection a person will write.
const LIST_QUERY = "current_page=1&page_size=10000&sort_by=start_date&sort_direction=desc";

async function fetchWritten(type: ReflectionType, userId: string): Promise<WrittenReflection[]> {
  const [reflections, metrics] = await Promise.all([
    apiClient.get<ListResponse<ReflectionListRow>>(`/latest/reflections/${type}?${LIST_QUERY}`),
    apiClient.get<ListResponse<ReflectionMetricRow>>(`/latest/reflections/${type}/metrics?${LIST_QUERY}`),
  ]);
  const satisfaction = new Map(
    metrics.data.filter((m) => m.user_id === userId).map((m) => [m.start_date, m.satisfaction ?? null]),
  );
  return reflections.data
    .filter((r) => r.user_id === userId)
    .map((r) => ({
      type,
      startDate: r.start_date,
      endDate: r.end_date,
      content: r.raw_markdown ?? "",
      satisfaction: satisfaction.get(r.start_date) ?? null,
    }));
}

async function fetchWeeklySatisfaction(userId: string): Promise<Map<string, number | null>> {
  const metrics = await apiClient.get<ListResponse<ReflectionMetricRow>>(
    `/latest/reflections/weekly/metrics?${LIST_QUERY}`,
  );
  return new Map(
    metrics.data.filter((m) => m.user_id === userId).map((m) => [m.start_date, m.satisfaction ?? null]),
  );
}

export interface AllReflections {
  written: WrittenReflection[];
  /** Weekly satisfaction by week start, including weeks rated but not written. */
  weeklySatisfaction: Map<string, number | null>;
  loading: boolean;
  error: boolean;
}

/** Every written reflection of both types, with its satisfaction. */
export function useAllReflections(): AllReflections {
  const [state, setState] = useState<AllReflections>({
    written: [],
    weeklySatisfaction: new Map(),
    loading: true,
    error: false,
  });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const user = await authApi.getMe();
        if (!user?.id) throw new Error("Not signed in");
        const [weekly, monthly, weeklySatisfaction] = await Promise.all([
          fetchWritten("weekly", user.id),
          fetchWritten("monthly", user.id),
          fetchWeeklySatisfaction(user.id),
        ]);
        if (!cancelled) {
          setState({ written: [...weekly, ...monthly], weeklySatisfaction, loading: false, error: false });
        }
      } catch (error) {
        console.error("Failed to load reflections:", error);
        if (!cancelled) setState((prev) => ({ ...prev, loading: false, error: true }));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return state;
}

/** The carry-forward text of a reflection (the previous one, for the review step), or null. */
export function useCarryForwardFrom(
  type: ReflectionType,
  period: ReflectionAvailabilityPeriod | null | undefined,
) {
  const [carryForward, setCarryForward] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const startDate = period?.startDate;
  const endDate = period?.endDate;

  useEffect(() => {
    if (!startDate || !endDate) {
      setCarryForward(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    reflectionsApi
      .getReflection(type, startDate, endDate)
      .then((r) => !cancelled && setCarryForward(r ? extractCarryForward(r.content) : null))
      .catch((error) => {
        console.warn("Previous reflection unavailable:", error);
        if (!cancelled) setCarryForward(null);
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [type, startDate, endDate]);

  return { carryForward, loading };
}

export interface ReviewDay {
  date: string;
  mood: number | null;
  firstLine: string;
}

export interface ReviewWeek {
  startDate: string;
  endDate: string;
  firstLine: string;
  /** The weekly reflection's markdown, or "" when not written. */
  content: string;
  satisfaction: number | null;
  written: boolean;
  mood: number | null;
  volatility: number | null;
}

export interface PeriodReview {
  current: MetricsSummary["averages"];
  previous: MetricsSummary["averages"];
  volatility: PeriodVolatility;
  previousVolatility: PeriodVolatility;
  /** The period's daily metrics by date. */
  dayMetrics: Map<string, DailyMetrics>;
  /** Weekly view: one row per day. */
  days: ReviewDay[];
  /** Monthly view: the weeks that start in the month. */
  weeks: ReviewWeek[];
  loading: boolean;
}

const NO_VOLATILITY: PeriodVolatility = { within: null, between: null, combined: null };

function previousPeriod(type: ReflectionType, startDate: string): { start: string; end: string } {
  if (type === "weekly") return { start: addDays(startDate, -7), end: addDays(startDate, -1) };
  const [y, m] = startDate.split("-").map(Number);
  return getMonthStartEnd(m === 1 ? y - 1 : y, m === 1 ? 11 : m - 2);
}

async function firstEntryLine(date: string): Promise<string> {
  const entries = await journalApi.getByDate(date);
  const first = [...entries].sort((a, b) => (a.writtenAt < b.writtenAt ? -1 : 1))[0];
  return first ? firstLine(first.content) : "";
}

function weekMondays(startDate: string, endDate: string): string[] {
  let monday = startDate;
  while (new Date(`${monday}T12:00:00`).getDay() !== 1) monday = addDays(monday, 1);
  const mondays: string[] = [];
  for (; monday <= endDate; monday = addDays(monday, 7)) mondays.push(monday);
  return mondays;
}

function meanMood(days: DailyMetrics[], start: string, end: string): number | null {
  const moods = days
    .filter((d) => d.date >= start && d.date <= end && d.overall_mood != null)
    .map((d) => d.overall_mood as number);
  return moods.length ? moods.reduce((s, v) => s + v, 0) / moods.length : null;
}

async function weeksOfMonth(startDate: string, endDate: string): Promise<ReviewWeek[]> {
  const user = await authApi.getMe();
  if (!user?.id) return [];
  const mondays = weekMondays(startDate, endDate);
  if (!mondays.length) return [];
  // The last week can run into the next month, so its figures need days past the month's end.
  const [written, span] = await Promise.all([
    fetchWritten("weekly", user.id),
    metricsApi.getSummary(mondays[0], addDays(mondays[mondays.length - 1], 6)).catch(() => null),
  ]);
  const days = span?.data ?? [];
  const byStart = new Map(written.map((w) => [w.startDate, w]));
  return mondays.map((monday) => {
    const end = addDays(monday, 6);
    const w = byStart.get(monday);
    return {
      startDate: monday,
      endDate: end,
      firstLine: w ? firstLine(w.content) : "",
      content: w?.content ?? "",
      satisfaction: w?.satisfaction ?? null,
      written: Boolean(w),
      mood: meanMood(days, monday, end),
      volatility: periodVolatility(days, monday, end).combined,
    };
  });
}

interface PeriodReviewOptions {
  /** Fetch each day's first line for the weekly view (seven journal requests). */
  withFirstLines?: boolean;
}

/** What the review column shows: averages and volatility against the previous period, and days or weeks. */
export function usePeriodReview(
  type: ReflectionType,
  startDate: string,
  endDate: string,
  { withFirstLines = true }: PeriodReviewOptions = {},
): PeriodReview {
  const [review, setReview] = useState<PeriodReview>({
    current: {},
    previous: {},
    volatility: NO_VOLATILITY,
    previousVolatility: NO_VOLATILITY,
    dayMetrics: new Map(),
    days: [],
    weeks: [],
    loading: true,
  });

  useEffect(() => {
    if (!startDate || !endDate) return;
    let cancelled = false;
    setReview((prev) => ({ ...prev, loading: true }));
    const prev = previousPeriod(type, startDate);
    (async () => {
      const [current, previous] = await Promise.all([
        metricsApi.getSummary(startDate, endDate).catch(() => null),
        metricsApi.getSummary(prev.start, prev.end).catch(() => null),
      ]);
      const dayMetrics = new Map<string, DailyMetrics>((current?.data ?? []).map((d) => [d.date, d]));
      let days: ReviewDay[] = [];
      let weeks: ReviewWeek[] = [];
      if (type === "weekly") {
        const dates = Array.from({ length: 7 }, (_, i) => addDays(startDate, i));
        const lines = withFirstLines
          ? await Promise.all(dates.map((d) => firstEntryLine(d).catch(() => "")))
          : dates.map(() => "");
        days = dates.map((date, i) => ({
          date,
          mood: dayMetrics.get(date)?.overall_mood ?? null,
          firstLine: lines[i],
        }));
      } else {
        weeks = await weeksOfMonth(startDate, endDate).catch(() => []);
      }
      if (!cancelled) {
        setReview({
          current: current?.averages ?? {},
          previous: previous?.averages ?? {},
          volatility: periodVolatility(current?.data ?? [], startDate, endDate),
          previousVolatility: periodVolatility(previous?.data ?? [], prev.start, prev.end),
          dayMetrics,
          days,
          weeks,
          loading: false,
        });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [type, startDate, endDate, withFirstLines]);

  return review;
}
