import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { promptsApi, type Prompt, type PromptCategory } from '../../api/prompts';
import { usePrompts } from '../../hooks/usePrompts';
import { AVOID_USED_WITHIN_DAYS, pickPrompt } from '../../utils/promptPicker';
import { InlineLoading } from '../loading/TreeLoader';
import { CloseIcon } from '../ui/icons';
import { usageLabel } from './promptFormat';

type PromptType = 'daily' | 'essay' | 'any';

const TYPES: { id: PromptType; label: string }[] = [
  { id: 'daily', label: 'Daily' },
  { id: 'essay', label: 'Essay' },
  { id: 'any', label: 'Any' },
];

const TYPE_CATEGORIES: Record<PromptType, PromptCategory[]> = {
  daily: ['daily'],
  essay: ['essay'],
  any: ['daily', 'essay'],
};

const sentenceCase = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const TYPE_STORAGE_KEY = 'promptSheet.type';

function loadType(): PromptType {
  const stored = localStorage.getItem(TYPE_STORAGE_KEY);
  return stored === 'daily' || stored === 'essay' || stored === 'any' ? stored : 'any';
}

interface PromptSheetProps {
  isOpen: boolean;
  onClose: () => void;
  onWrite: (prompt: Prompt) => void;
}

/** One random prompt with Another and Write about this: a bottom sheet on phones, a dialog on desktop. */
export function PromptSheet({ isOpen, onClose, onWrite }: PromptSheetProps) {
  const { prompts, loading, refresh } = usePrompts();
  const [type, setType] = useState<PromptType>(loadType);
  const [current, setCurrent] = useState<Prompt | null>(null);

  const pick = useCallback(
    (forType: PromptType, excludeId?: string) =>
      pickPrompt(prompts, {
        categories: TYPE_CATEGORIES[forType],
        avoidUsedWithinDays: AVOID_USED_WITHIN_DAYS,
        excludeId,
      }),
    [prompts]
  );

  // fresh use counts each time it opens; the cached list shows meanwhile
  useEffect(() => {
    if (isOpen) void refresh();
    else setCurrent(null);
  }, [isOpen, refresh]);

  useEffect(() => {
    if (isOpen && current === null && !loading) setCurrent(pick(type));
  }, [isOpen, current, loading, pick, type]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const chooseType = (next: PromptType) => {
    setType(next);
    localStorage.setItem(TYPE_STORAGE_KEY, next);
    setCurrent(pick(next));
  };

  const write = () => {
    if (!current) return;
    // recording use must never block writing
    promptsApi.markUsed(current.id).catch((err) => console.error('Failed to record prompt use:', err));
    onWrite(current);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
      <div className="absolute inset-0 bg-black/30" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="prompt-sheet-title"
        className="relative w-full sm:max-w-lg bg-white rounded-t-2xl sm:rounded-2xl shadow-xl px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:p-6"
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-gray-200 sm:hidden" aria-hidden="true" />
        <div className="flex items-center justify-between mb-3">
          <h2 id="prompt-sheet-title" className="text-base font-semibold text-gray-900">
            Prompt
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 -mr-1.5 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100"
            aria-label="Close"
          >
            <CloseIcon />
          </button>
        </div>

        <div className="inline-flex rounded-lg bg-gray-100 p-0.5 mb-3" role="radiogroup" aria-label="Prompt type">
          {TYPES.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={type === id}
              onClick={() => chooseType(id)}
              className={`px-3 py-1 text-sm rounded-md ${
                type === id ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="rounded-xl border border-gray-200 px-4 py-4 min-h-[7rem] flex items-center">
          {current ? (
            <p className="text-lg leading-snug text-gray-900">{current.text}</p>
          ) : loading ? (
            <InlineLoading text="Finding a prompt" />
          ) : (
            <p className="text-sm text-gray-500">No prompts here. Unhide some on the prompts page.</p>
          )}
        </div>
        <p className="mt-2 text-xs text-gray-500 min-h-[1rem]">
          {current && sentenceCase(usageLabel(current))}
        </p>

        <div className="mt-4 flex items-center gap-2">
          <Link to="/prompts" onClick={onClose} className="mr-auto text-sm text-gray-500 hover:text-gray-800">
            Browse all<span className="hidden sm:inline"> prompts</span> →
          </Link>
          <button
            type="button"
            onClick={() => setCurrent(pick(type, current?.id))}
            disabled={!current}
            className="px-3 py-2 text-sm rounded-lg border border-gray-300 text-gray-800 hover:bg-gray-50 disabled:opacity-40"
          >
            Another
          </button>
          <button
            type="button"
            onClick={write}
            disabled={!current}
            className="px-4 py-2 text-sm rounded-lg bg-jade-600 text-white hover:bg-jade-700 disabled:opacity-40"
          >
            Write about this
          </button>
        </div>
      </div>
    </div>
  );
}
