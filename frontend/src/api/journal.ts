import { apiClient, type ApiError } from './client';
import { authApi } from './auth';
import type { JournalEntry, CalendarEntry } from '../types/journal';

// Backend response types
interface SingleItemResponse<T> {
  data: T | null;
}

interface EntryWithDateResponse {
  id: string;
  thread_id: string;
  raw_markdown: string | null;
  date: string; // ISO date string (YYYY-MM-DD)
  written_at: string; // ISO datetime string
  created_at: string; // ISO datetime string
  updated_at: string; // ISO datetime string
}

interface EntryResponse {
  id: string;
  thread_id: string;
  raw_markdown: string | null;
  written_at: string; // ISO datetime string
  created_at: string; // ISO datetime string
  updated_at: string; // ISO datetime string
}

interface CalendarEntryResponse {
  date: string; // ISO date string (YYYY-MM-DD)
  hasEntry: boolean;
  hasMetrics?: boolean;
  hasSleepMetrics?: boolean;
  hasCompleteMetrics?: boolean;
}

// Helper function to get user ID
async function getUserId(): Promise<string> {
  const user = await authApi.getMe();
  if (!user || !user.id) {
    throw new Error('User not authenticated. Please log in.');
  }
  return user.id;
}

// Helper function to map backend entry to frontend entry
function mapEntryToFrontend(entry: EntryWithDateResponse): JournalEntry {
  return {
    id: entry.id,
    date: entry.date,
    content: entry.raw_markdown || '',
    writtenAt: entry.written_at,
    createdAt: entry.created_at,
    updatedAt: entry.updated_at,
  };
}

// Helper function to map backend entry (without date) to frontend entry, preserving date
function mapEntryToFrontendWithDate(
  entry: EntryResponse,
  date: string
): JournalEntry {
  return {
    id: entry.id,
    date: date,
    content: entry.raw_markdown || '',
    writtenAt: entry.written_at,
    createdAt: entry.created_at,
    updatedAt: entry.updated_at,
  };
}

function getTodayDate(): string {
  return new Date().toISOString().split('T')[0];
}

export const journalApi = {
  async getToday(): Promise<JournalEntry[]> {
    const today = getTodayDate();
    return this.getByDate(today);
  },

  async getByDate(date: string): Promise<JournalEntry[]> {
    const user_id = await getUserId();
    const response = await apiClient.get<
      SingleItemResponse<EntryWithDateResponse[]>
    >(`/latest/entries/date/${date}?user_id=${user_id}`);
    
    if (!response.data) {
      return [];
    }
    
    return response.data.map(mapEntryToFrontend);
  },

  /**
   * Create an entry with a client-chosen id. Idempotent: repeating it with the same id returns the
   * existing entry unchanged, so retries can never duplicate.
   */
  async createEntry(
    date: string,
    content: string,
    options: { id: string; writtenAt?: string }
  ): Promise<JournalEntry> {
    const user_id = await getUserId();
    const response = await apiClient.post<
      SingleItemResponse<EntryWithDateResponse>
    >('/latest/entries/with-thread', {
      id: options.id,
      user_id: user_id,
      date: date,
      raw_markdown: content,
      ...(options.writtenAt ? { written_at: options.writtenAt } : {}),
    });
    
    if (!response.data) {
      throw new Error('Failed to create entry: no data returned');
    }
    
    return mapEntryToFrontend(response.data);
  },

  /**
   * Update an entry. With `expectedUpdatedAt`, the server rejects the write with status 409 if the
   * entry changed since that version (e.g. edited on another device).
   */
  async updateEntry(
    id: string,
    content: string,
    writtenAt?: string,
    options?: { date?: string; expectedUpdatedAt?: string }
  ): Promise<JournalEntry> {
    let date = options?.date;
    if (date === undefined) {
      const existing = await this.getById(id);
      if (!existing) {
        throw new Error('Entry not found');
      }
      date = existing.date;
    }

    const patchPayload: {
      id: string;
      raw_markdown?: string;
      written_at?: string;
      expected_updated_at?: string;
    } = { id, raw_markdown: content };
    if (writtenAt !== undefined) {
      patchPayload.written_at = writtenAt;
    }
    if (options?.expectedUpdatedAt !== undefined) {
      patchPayload.expected_updated_at = options.expectedUpdatedAt;
    }

    const patchResponse = await apiClient.patch<
      SingleItemResponse<EntryResponse[]>
    >('/latest/entries', [patchPayload]);

    if (!patchResponse.data || patchResponse.data.length === 0) {
      throw new Error('Failed to update entry: no data returned');
    }

    return mapEntryToFrontendWithDate(patchResponse.data[0], date);
  },

  /** Fetch one entry, or null if it does not exist. */
  async getById(id: string): Promise<JournalEntry | null> {
    try {
      const response = await apiClient.get<
        SingleItemResponse<EntryWithDateResponse>
      >(`/latest/entries/by_user_id/${id}`);
      return response.data ? mapEntryToFrontend(response.data) : null;
    } catch (error) {
      if ((error as ApiError).status === 404) {
        return null;
      }
      throw error;
    }
  },

  async deleteEntry(id: string): Promise<void> {
    await apiClient.delete(`/latest/entries/${id}`);
  },

  async getCalendar(): Promise<CalendarEntry[]> {
    const user_id = await getUserId();
    
    // Get calendar for current month
    const now = new Date();
    const startDate = new Date(now.getFullYear(), now.getMonth(), 1);
    const endDate = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    
    const startDateStr = startDate.toISOString().split('T')[0];
    const endDateStr = endDate.toISOString().split('T')[0];
    
    const response = await apiClient.get<
      SingleItemResponse<CalendarEntryResponse[]>
    >(
      `/latest/entries/calendar?user_id=${user_id}&start_date=${startDateStr}&end_date=${endDateStr}`
    );
    
    if (!response.data) {
      return [];
    }
    
    return response.data.map((entry) => ({
      date: entry.date,
      hasEntry: entry.hasEntry,
      hasMetrics: entry.hasMetrics,
      hasSleepMetrics: entry.hasSleepMetrics,
      hasCompleteMetrics: entry.hasCompleteMetrics,
    }));
  },

  async getCalendarRange(startDate: string, endDate: string): Promise<CalendarEntry[]> {
    const user_id = await getUserId();
    
    const response = await apiClient.get<
      SingleItemResponse<CalendarEntryResponse[]>
    >(
      `/latest/entries/calendar?user_id=${user_id}&start_date=${startDate}&end_date=${endDate}`
    );
    
    if (!response.data) {
      return [];
    }
    
    return response.data.map((entry) => ({
      date: entry.date,
      hasEntry: entry.hasEntry,
      hasMetrics: entry.hasMetrics,
      hasSleepMetrics: entry.hasSleepMetrics,
      hasCompleteMetrics: entry.hasCompleteMetrics,
    }));
  },
};
