import { apiClient } from './client';
import { prompts as builtinPrompts } from '../data/prompts';

export type PromptCategory = 'daily' | 'essay' | 'evening';

export interface Prompt {
  id: string;
  text: string;
  category: PromptCategory;
  builtin: boolean;
  starred: boolean;
  hidden: boolean;
  position: number;
  useCount: number;
  lastUsedAt: string | null;
}

interface PromptResponse {
  id: string;
  text: string;
  category: PromptCategory;
  builtin_key: string | null;
  builtin: boolean;
  starred: boolean;
  hidden: boolean;
  position: number;
  use_count: number;
  last_used_at: string | null;
}

const BASE = '/latest/prompts';

// Offline stand-ins are read-only and carry ids of this form, e.g. `builtin:daily:3`.
const FALLBACK_PREFIX = 'builtin:';

// Kept in step with the backend's evening built-ins (services/prompts/builtins.py).
const FALLBACK_EVENING = [
  'What went well today?',
  'What took energy today?',
  "What's one thing for tomorrow?",
];

function toPrompt(data: PromptResponse): Prompt {
  return {
    id: data.id,
    text: data.text,
    category: data.category,
    builtin: data.builtin,
    starred: data.starred,
    hidden: data.hidden,
    position: data.position,
    useCount: data.use_count,
    lastUsedAt: data.last_used_at,
  };
}

/** True for the read-only offline stand-ins from `fallbackPrompts()`. */
export function isFallbackPrompt(id: string): boolean {
  return id.startsWith(FALLBACK_PREFIX);
}

/** The built-in prompts from `data/prompts.ts` as read-only Prompts, for when the API can't be reached. */
export function fallbackPrompts(): Prompt[] {
  const groups: [PromptCategory, string[]][] = [
    ['daily', builtinPrompts.daily],
    ['essay', builtinPrompts.essay],
    ['evening', FALLBACK_EVENING],
  ];
  return groups.flatMap(([category, texts]) =>
    texts.map((text, index) => ({
      id: `${FALLBACK_PREFIX}${category}:${index}`,
      text,
      category,
      builtin: true,
      starred: false,
      hidden: false,
      position: index,
      useCount: 0,
      lastUsedAt: null,
    }))
  );
}

function rejectFallback(id: string): void {
  if (isFallbackPrompt(id)) throw new Error('Prompts can only be changed when online');
}

export const promptsApi = {
  async list(): Promise<Prompt[]> {
    const { data } = await apiClient.get<{ data: PromptResponse[] | null }>(BASE);
    return (data ?? []).map(toPrompt);
  },

  async create(input: { text: string; category: PromptCategory }): Promise<Prompt> {
    const { data } = await apiClient.post<{ data: PromptResponse }>(BASE, input);
    return toPrompt(data);
  },

  async update(
    id: string,
    patch: Partial<Pick<Prompt, 'text' | 'starred' | 'hidden' | 'position'>>
  ): Promise<Prompt> {
    rejectFallback(id);
    const { data } = await apiClient.patch<{ data: PromptResponse }>(`${BASE}/${id}`, patch);
    return toPrompt(data);
  },

  async remove(id: string): Promise<void> {
    rejectFallback(id);
    await apiClient.delete<null>(`${BASE}/${id}`);
  },

  async restoreBuiltins(): Promise<void> {
    await apiClient.post<unknown>(`${BASE}/restore-builtins`);
  },

  async markUsed(id: string): Promise<void> {
    if (isFallbackPrompt(id)) return;
    await apiClient.post<unknown>(`${BASE}/${id}/use`);
  },
};
