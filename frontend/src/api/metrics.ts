import { apiClient } from './client';
import { threadsApi } from './threads';
import type { AwakePeriod, DailyMetrics, FieldSources, MetricsSummary } from '../types/metrics';

// Backend response types
interface SingleItemResponse<T> {
  data: T | null;
}

interface PaginatedResponse<T> {
  data: T[];
  current_page: number;
  page_size: number;
  total_records: number;
  total_pages: number;
  sort_by: string;
  sort_direction: string;
}

interface MetricResponse {
  id: string;
  thread_id: string;
  date?: string;
  went_to_bed_at?: string | null;
  asleep_by: string | null;
  awoke_at: string | null;
  out_of_bed_at: string | null;
  sleep_quality: number | null;
  physical_activity: number | null;
  overall_mood: number | null;
  mood_volatility: number | null;
  paid_productivity: number | null;
  personal_productivity: number | null;
  additional_metrics: Record<string, unknown> | null;
  naps: { asleep_at: string; awoke_at: string; quality: number | null }[] | null;
  awake_periods?: AwakePeriod[] | null;
  timezone?: string | null;
  field_sources?: FieldSources | null;
  created_at: string;
  updated_at: string;
}

function daysBetween(from: string, to: string): number {
  const start = new Date(from);
  const end = new Date(to);
  const diffMs = end.getTime() - start.getTime();
  return Math.floor(diffMs / (1000 * 60 * 60 * 24)) + 1;
}

async function fetchAllMetricsInRange(
  from: string,
  to: string
): Promise<MetricResponse[]> {
  const pageSize = 1000;
  const rangeDays = daysBetween(from, to);

  const params = new URLSearchParams({
    start_date: from,
    end_date: to,
    sort_by: 'date',
    sort_direction: 'asc',
    page_size: String(pageSize),
    current_page: '1',
  });

  const firstPage = await apiClient.get<PaginatedResponse<MetricResponse>>(
    `/latest/metrics?${params.toString()}`
  );

  const allMetrics = [...firstPage.data];

  if (rangeDays > 1000 && firstPage.total_pages > 1) {
    for (let page = 2; page <= firstPage.total_pages; page++) {
      params.set('current_page', String(page));
      const pageResponse = await apiClient.get<PaginatedResponse<MetricResponse>>(
        `/latest/metrics?${params.toString()}`
      );
      allMetrics.push(...pageResponse.data);
    }
  }

  return allMetrics;
}

// Helper to convert backend metric to frontend format
function metricToDailyMetrics(metric: MetricResponse, date: string): DailyMetrics {
  return {
    date,
    thread_id: metric.thread_id,
    went_to_bed_at: metric.went_to_bed_at ?? null,
    asleep_by: metric.asleep_by,
    awoke_at: metric.awoke_at,
    out_of_bed_at: metric.out_of_bed_at,
    sleep_quality: metric.sleep_quality,
    physical_activity: metric.physical_activity,
    overall_mood: metric.overall_mood,
    mood_volatility: metric.mood_volatility,
    paid_productivity: metric.paid_productivity,
    personal_productivity: metric.personal_productivity,
    naps: metric.naps ?? null,
    awake_periods: metric.awake_periods ?? null,
    timezone: metric.timezone ?? null,
    field_sources: metric.field_sources ?? null,
  };
}

// Helper to convert frontend metrics to backend format
function dailyMetricsToMetricCreate(
  metrics: DailyMetrics,
  thread_id: string
): Omit<MetricResponse, 'id' | 'created_at' | 'updated_at' | 'date'> {
  return {
    thread_id,
    went_to_bed_at: metrics.went_to_bed_at || null,
    asleep_by: metrics.asleep_by || null,
    awoke_at: metrics.awoke_at || null,
    out_of_bed_at: metrics.out_of_bed_at || null,
    sleep_quality: metrics.sleep_quality ?? null,
    physical_activity: metrics.physical_activity ?? null,
    overall_mood: metrics.overall_mood ?? null,
    mood_volatility: metrics.mood_volatility ?? null,
    paid_productivity: metrics.paid_productivity ?? null,
    personal_productivity: metrics.personal_productivity ?? null,
    additional_metrics: null,
    naps: metrics.naps ?? null,
    awake_periods: metrics.awake_periods ?? null,
    timezone: metrics.timezone ?? null,
  };
}

export const metricsApi = {
  /**
   * Get metrics for a specific date
   */
  async getDaily(date: string): Promise<DailyMetrics | null> {
    const thread = await threadsApi.getOrCreateThread(date);

    const response = await apiClient.get<PaginatedResponse<MetricResponse>>(
      '/latest/metrics?current_page=1&page_size=1000&sort_by=date&sort_direction=desc'
    );

    const metric = response.data.find((m) => m.thread_id === thread.id);

    if (!metric) {
      return null;
    }

    return metricToDailyMetrics(metric, date);
  },

  /**
   * Save metrics for a specific date (uses upsert)
   */
  async saveDaily(date: string, metrics: DailyMetrics): Promise<DailyMetrics> {
    const thread = await threadsApi.getOrCreateThread(date);

    const metricData = dailyMetricsToMetricCreate(metrics, thread.id);

    const response = await apiClient.post<SingleItemResponse<MetricResponse[]>>(
      '/latest/metrics/upsert',
      [metricData]
    );

    if (!response.data || response.data.length === 0) {
      throw new Error('Failed to save metrics: no data returned');
    }

    return metricToDailyMetrics(response.data[0], date);
  },

  /**
   * Get the first dates with a paid and with a personal productivity score (all-time), or null for never.
   */
  async getFirstProductivityDates(): Promise<{ paid: string | null; personal: string | null }> {
    let paid: string | null = null;
    let personal: string | null = null;
    // Oldest first, a page at a time, until both are found: usually the first page.
    for (let page = 1; ; page++) {
      const params = new URLSearchParams({ sort_by: 'date', sort_direction: 'asc', page_size: '200', current_page: String(page) });
      const response = await apiClient.get<PaginatedResponse<MetricResponse>>(`/latest/metrics?${params.toString()}`);
      for (const m of response.data) {
        if (paid == null && m.paid_productivity != null) paid = m.date ?? null;
        if (personal == null && m.personal_productivity != null) personal = m.date ?? null;
      }
      if ((paid != null && personal != null) || page >= response.total_pages) return { paid, personal };
    }
  },

  /**
   * Get the earliest metrics date for the current user (all-time).
   */
  async getEarliestDate(): Promise<string | null> {
    const params = new URLSearchParams({
      sort_by: 'date',
      sort_direction: 'asc',
      page_size: '1',
      current_page: '1',
    });

    const response = await apiClient.get<PaginatedResponse<MetricResponse>>(
      `/latest/metrics?${params.toString()}`
    );

    const first = response.data[0];
    return first?.date ?? null;
  },

  /**
   * Get metrics summary for a date range
   */
  async getSummary(from: string, to: string): Promise<MetricsSummary> {
    const metrics = await fetchAllMetricsInRange(from, to);

    const data: DailyMetrics[] = metrics
      .filter((metric) => metric.date)
      .map((metric) => metricToDailyMetrics(metric, metric.date!));

    const averages: MetricsSummary['averages'] = {};
    if (data.length > 0) {
      const numericFields = [
        'sleep_quality',
        'physical_activity',
        'overall_mood',
        'mood_volatility',
        'paid_productivity',
        'personal_productivity',
      ] as const;

      numericFields.forEach((field) => {
        const values = data
          .map((d) => d[field])
          .filter((v): v is number => typeof v === 'number' && v !== null);
        if (values.length > 0) {
          averages[field] = values.reduce((a, b) => a + b, 0) / values.length;
        }
      });
    }

    return {
      from,
      to,
      averages,
      data,
    };
  },
};
