import { apiClient } from './client';

export type IssueState = 'open' | 'closed';

export interface Issue {
  id: string;
  title: string;
  body: string;
  isOpen: boolean;
  closedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface IssueCounts {
  open: number;
  closed: number;
}

export interface IssueChanges {
  title?: string;
  body?: string;
  isOpen?: boolean;
}

interface IssueResponse {
  id: string;
  title: string;
  body: string;
  is_open: boolean;
  closed_at: string | null;
  created_at: string;
  updated_at: string;
}

// no paging UI: one page comfortably holds a personal issue list
const PAGE_SIZE = 500;

function toIssue(data: IssueResponse): Issue {
  return {
    id: data.id,
    title: data.title,
    body: data.body,
    isOpen: data.is_open,
    closedAt: data.closed_at,
    createdAt: data.created_at,
    updatedAt: data.updated_at,
  };
}

export const issuesApi = {
  async list(state: IssueState): Promise<Issue[]> {
    const { data } = await apiClient.get<{ data: IssueResponse[] | null }>(
      `/latest/issues?state=${state}&page_size=${PAGE_SIZE}`
    );
    return (data ?? []).map(toIssue);
  },

  async get(id: string): Promise<Issue> {
    const { data } = await apiClient.get<{ data: IssueResponse }>(`/latest/issues/${id}`);
    return toIssue(data);
  },

  async counts(): Promise<IssueCounts> {
    const { data } = await apiClient.get<{ data: IssueCounts }>('/latest/issues/counts');
    return data;
  },

  async create(title: string, body: string): Promise<Issue> {
    const { data } = await apiClient.post<{ data: IssueResponse }>('/latest/issues', { title, body });
    return toIssue(data);
  },

  async update(id: string, changes: IssueChanges): Promise<Issue> {
    const payload: Record<string, unknown> = {};
    if (changes.title !== undefined) payload.title = changes.title;
    if (changes.body !== undefined) payload.body = changes.body;
    if (changes.isOpen !== undefined) payload.is_open = changes.isOpen;
    const { data } = await apiClient.patch<{ data: IssueResponse }>(`/latest/issues/${id}`, payload);
    return toIssue(data);
  },

  async remove(id: string): Promise<void> {
    await apiClient.delete<null>(`/latest/issues/${id}`);
  },
};
