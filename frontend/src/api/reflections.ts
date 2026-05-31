import { apiClient } from './client';
import { authApi } from './auth';
import type {
  ReflectionAvailability,
  ReflectionEntry,
  ReflectionMetrics,
  ReflectionNavigation,
  ReflectionType,
} from '../types/reflections';

interface SingleItemResponse<T> {
  data: T | null;
}

interface ReflectionResponse {
  id: string;
  user_id: string;
  raw_markdown: string | null;
  written_at: string;
  start_date: string;
  end_date: string;
  created_at: string;
  updated_at: string;
}

interface ReflectionMetricResponse {
  id: string;
  user_id: string;
  start_date: string;
  end_date: string;
  satisfaction: number | null;
  created_at: string;
  updated_at: string;
}

interface AvailabilityResponse {
  reflection_type: ReflectionType;
  start_date: string;
  end_date: string;
  periods: Array<{
    id: string;
    start_date: string;
    end_date: string;
  }>;
}

interface NavigationResponse {
  previous: { id: string; start_date: string; end_date: string } | null;
  next: { id: string; start_date: string; end_date: string } | null;
}

async function getUserId(): Promise<string> {
  const user = await authApi.getMe();
  if (!user || !user.id) {
    throw new Error('User not authenticated. Please log in.');
  }
  return user.id;
}

function mapReflectionResponse(
  response: ReflectionResponse,
  type: ReflectionType
): ReflectionEntry {
  return {
    id: response.id,
    userId: response.user_id,
    type,
    startDate: response.start_date,
    endDate: response.end_date,
    content: response.raw_markdown || '',
    writtenAt: response.written_at,
    createdAt: response.created_at,
    updatedAt: response.updated_at,
  };
}

function mapMetricResponse(
  response: ReflectionMetricResponse,
  type: ReflectionType
): ReflectionMetrics {
  return {
    id: response.id,
    userId: response.user_id,
    type,
    startDate: response.start_date,
    endDate: response.end_date,
    satisfaction: response.satisfaction ?? null,
    createdAt: response.created_at,
    updatedAt: response.updated_at,
  };
}

function mapAvailability(response: AvailabilityResponse): ReflectionAvailability {
  return {
    reflectionType: response.reflection_type,
    startDate: response.start_date,
    endDate: response.end_date,
    periods: response.periods.map((period) => ({
      id: period.id,
      startDate: period.start_date,
      endDate: period.end_date,
    })),
  };
}

function mapNavigation(response: NavigationResponse | null): ReflectionNavigation {
  if (!response) {
    return {};
  }
  return {
    previous: response.previous
      ? {
          id: response.previous.id,
          startDate: response.previous.start_date,
          endDate: response.previous.end_date,
        }
      : null,
    next: response.next
      ? {
          id: response.next.id,
          startDate: response.next.start_date,
          endDate: response.next.end_date,
        }
      : null,
  };
}

export const reflectionsApi = {
  async getReflection(
    type: ReflectionType,
    startDate: string,
    endDate: string
  ): Promise<ReflectionEntry | null> {
    const user_id = await getUserId();
    const response = await apiClient.get<
      SingleItemResponse<ReflectionResponse>
    >(
      `/latest/reflections/${type}/period?user_id=${user_id}&start_date=${startDate}&end_date=${endDate}`
    );
    if (!response.data) {
      return null;
    }
    return mapReflectionResponse(response.data, type);
  },

  async upsertReflection(
    entry: ReflectionEntry
  ): Promise<ReflectionEntry> {
    const payload = {
      user_id: entry.userId,
      start_date: entry.startDate,
      end_date: entry.endDate,
      raw_markdown: entry.content,
      written_at: entry.writtenAt,
    };
    const response = await apiClient.post<
      SingleItemResponse<ReflectionResponse[]>
    >(`/latest/reflections/${entry.type}/upsert`, [payload]);
    if (!response.data || response.data.length === 0) {
      throw new Error('Failed to save reflection: no data returned');
    }
    return mapReflectionResponse(response.data[0], entry.type);
  },

  async getAvailability(
    type: ReflectionType,
    startDate: string,
    endDate: string
  ): Promise<ReflectionAvailability> {
    const user_id = await getUserId();
    const response = await apiClient.get<
      SingleItemResponse<AvailabilityResponse>
    >(
      `/latest/reflections/availability?type=${type}&user_id=${user_id}&start_date=${startDate}&end_date=${endDate}`
    );
    if (!response.data) {
      return {
        reflectionType: type,
        startDate,
        endDate,
        periods: [],
      };
    }
    return mapAvailability(response.data);
  },

  async getNavigation(
    type: ReflectionType,
    startDate: string
  ): Promise<ReflectionNavigation> {
    const user_id = await getUserId();
    const response = await apiClient.get<
      SingleItemResponse<NavigationResponse>
    >(
      `/latest/reflections/next-prev?type=${type}&user_id=${user_id}&start_date=${startDate}`
    );
    return mapNavigation(response.data);
  },

  async getMetrics(
    type: ReflectionType,
    startDate: string,
    endDate: string
  ): Promise<ReflectionMetrics | null> {
    const user_id = await getUserId();
    const response = await apiClient.get<
      SingleItemResponse<ReflectionMetricResponse>
    >(
      `/latest/reflections/${type}/metrics/period?user_id=${user_id}&start_date=${startDate}&end_date=${endDate}`
    );
    if (!response.data) {
      return null;
    }
    return mapMetricResponse(response.data, type);
  },

  async upsertMetrics(
    metrics: ReflectionMetrics
  ): Promise<ReflectionMetrics> {
    const payload = {
      user_id: metrics.userId,
      start_date: metrics.startDate,
      end_date: metrics.endDate,
      satisfaction: metrics.satisfaction,
    };
    const response = await apiClient.post<
      SingleItemResponse<ReflectionMetricResponse[]>
    >(`/latest/reflections/${metrics.type}/metrics/upsert`, [payload]);
    if (!response.data || response.data.length === 0) {
      throw new Error('Failed to save reflection metrics: no data returned');
    }
    return mapMetricResponse(response.data[0], metrics.type);
  },
};
