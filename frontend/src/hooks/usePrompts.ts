import { useCallback, useEffect, useState } from 'react';
import { fallbackPrompts, promptsApi, type Prompt } from '../api/prompts';

// Last good list, shared across hook instances so the prompt sheet opens without waiting.
let cache: Prompt[] | null = null;

interface UsePromptsResult {
  prompts: Prompt[];
  loading: boolean;
  /** Set when the API failed; `prompts` then holds the read-only built-ins (or the last good list). */
  error: string | null;
  refresh: () => Promise<void>;
  /** Change the local list straight away (optimistic updates); the next refresh replaces it. */
  applyLocal: (update: (prev: Prompt[]) => Prompt[]) => void;
}

/** Load the user's prompts, falling back to the built-ins from `data/prompts.ts` when offline. */
export function usePrompts(): UsePromptsResult {
  const [prompts, setPrompts] = useState<Prompt[]>(cache ?? []);
  const [loading, setLoading] = useState(cache === null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const list = await promptsApi.list();
      cache = list;
      setPrompts(list);
      setError(null);
    } catch (err) {
      console.error('Failed to load prompts:', err);
      setPrompts(cache ?? fallbackPrompts());
      setError(err instanceof Error ? err.message : 'Could not load prompts');
    } finally {
      setLoading(false);
    }
  }, []);

  const applyLocal = useCallback((update: (prev: Prompt[]) => Prompt[]) => {
    setPrompts((prev) => {
      const next = update(prev);
      if (cache !== null) cache = next;
      return next;
    });
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { prompts, loading, error, refresh, applyLocal };
}
