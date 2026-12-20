import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { promptsApi, type Prompt, type PromptCategory } from '../api/prompts';
import { PageHeader } from '../components/layout/PageHeader';
import { LoadingScreen } from '../components/loading/TreeLoader';
import { NewPromptForm } from '../components/prompts/NewPromptForm';
import { PromptRow } from '../components/prompts/PromptRow';
import { PlusIcon, SearchIcon, StarIcon } from '../components/ui/icons';
import { usePrompts } from '../hooks/usePrompts';
import { AVOID_USED_WITHIN_DAYS, pickPrompt } from '../utils/promptPicker';

type Filter = 'all' | 'daily' | 'essay' | 'evening' | 'mine' | 'starred' | 'hidden';
type PromptPatch = Partial<Pick<Prompt, 'text' | 'starred' | 'hidden' | 'position'>>;

const FILTERS: { id: Filter; label: string; matches: (p: Prompt) => boolean }[] = [
  { id: 'all', label: 'All', matches: (p) => !p.hidden && p.category !== 'evening' },
  { id: 'daily', label: 'Daily', matches: (p) => !p.hidden && p.category === 'daily' },
  { id: 'essay', label: 'Essay', matches: (p) => !p.hidden && p.category === 'essay' },
  // hidden questions stay in place here so the order can be edited as one set
  { id: 'evening', label: 'End of day', matches: (p) => p.category === 'evening' },
  { id: 'mine', label: 'Mine', matches: (p) => !p.hidden && !p.builtin },
  { id: 'starred', label: 'Starred', matches: (p) => !p.hidden && p.starred },
  { id: 'hidden', label: 'Hidden', matches: (p) => p.hidden },
];

const SURPRISE_CATEGORIES: PromptCategory[] = ['daily', 'essay'];

const matcher = (filter: Filter) => FILTERS.find((f) => f.id === filter)!.matches;

function countFor(filter: Filter, prompts: Prompt[]): number {
  const matches = matcher(filter);
  return prompts.filter((p) => matches(p) && (filter !== 'evening' || !p.hidden)).length;
}

function byPosition(a: Prompt, b: Prompt): number {
  return a.position - b.position || a.id.localeCompare(b.id);
}

export function PromptsPage() {
  const navigate = useNavigate();
  const { prompts, loading, error, refresh, applyLocal } = usePrompts();
  const [searchParams] = useSearchParams();
  // ?filter=evening comes from the end-of-day check-in's "Edit questions".
  const [filter, setFilter] = useState<Filter>(() => {
    const asked = searchParams.get('filter');
    return FILTERS.some((f) => f.id === asked) ? (asked as Filter) : 'all';
  });
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const [surprise, setSurprise] = useState<Prompt | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmingRestore, setConfirmingRestore] = useState(false);
  const offline = error !== null;

  const pickSurprise = useCallback(
    (excludeId?: string) =>
      pickPrompt(prompts, { categories: SURPRISE_CATEGORIES, avoidUsedWithinDays: AVOID_USED_WITHIN_DAYS, excludeId }),
    [prompts]
  );

  useEffect(() => {
    if (surprise === null && prompts.length > 0) setSurprise(pickSurprise());
  }, [surprise, prompts, pickSurprise]);

  const replaceLocal = (updated: Prompt) => applyLocal((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));

  const fail = async (message: string, err: unknown) => {
    console.error(`${message}:`, err);
    setActionError(message);
    await refresh();
  };

  const update = async (prompt: Prompt, patch: PromptPatch): Promise<boolean> => {
    setActionError(null);
    replaceLocal({ ...prompt, ...patch });
    try {
      replaceLocal(await promptsApi.update(prompt.id, patch));
      return true;
    } catch (err) {
      await fail('Could not save that change', err);
      return false;
    }
  };

  const add = async (input: { text: string; category: PromptCategory }): Promise<boolean> => {
    setActionError(null);
    try {
      const created = await promptsApi.create(input);
      applyLocal((prev) => [...prev, created]);
      setAdding(false);
      return true;
    } catch (err) {
      await fail('Could not add the prompt', err);
      return false;
    }
  };

  const remove = async (prompt: Prompt) => {
    setActionError(null);
    applyLocal((prev) => prev.filter((p) => p.id !== prompt.id));
    try {
      await promptsApi.remove(prompt.id);
    } catch (err) {
      await fail('Could not delete the prompt', err);
    }
  };

  const restoreBuiltins = async () => {
    setActionError(null);
    setConfirmingRestore(false);
    try {
      await promptsApi.restoreBuiltins();
    } catch (err) {
      console.error('Could not restore built-in prompts:', err);
      setActionError('Could not restore built-in prompts');
    }
    await refresh();
  };

  // renumber the whole end-of-day set so duplicate or gappy positions can't stall a move
  const move = async (ordered: Prompt[], index: number, delta: -1 | 1) => {
    const next = [...ordered];
    [next[index], next[index + delta]] = [next[index + delta], next[index]];
    const newPositions = new Map(next.map((p, position) => [p.id, position]));
    const changed = next.filter((p) => p.position !== newPositions.get(p.id));
    setActionError(null);
    applyLocal((prev) => prev.map((p) => ({ ...p, position: newPositions.get(p.id) ?? p.position })));
    try {
      const saved = await Promise.all(changed.map((p) => promptsApi.update(p.id, { position: newPositions.get(p.id)! })));
      saved.forEach(replaceLocal);
    } catch (err) {
      await fail('Could not reorder the questions', err);
    }
  };

  // the day page reads ?prompt=<id>; use is recorded here so it is counted once
  const write = (prompt: Prompt) => {
    promptsApi.markUsed(prompt.id).catch((err) => console.error('Failed to record prompt use:', err));
    navigate(`/?prompt=${encodeURIComponent(prompt.id)}`);
  };

  const visible = useMemo(() => {
    const matches = matcher(filter);
    const needle = query.trim().toLowerCase();
    const list = prompts.filter((p) => matches(p) && (!needle || p.text.toLowerCase().includes(needle)));
    return filter === 'evening' ? list.sort(byPosition) : list;
  }, [prompts, filter, query]);

  // reorder only when the whole set is on screen, so moves are between real neighbours
  const canReorder = filter === 'evening' && !query.trim() && !offline;

  if (loading && prompts.length === 0) return <LoadingScreen fullScreen={false} note="Gathering prompts" />;

  return (
    <div className="w-full max-w-3xl mx-auto px-4 pt-5 pb-16 bg-white min-h-screen">
      <PageHeader title="Prompts">
        {!offline && (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="flex items-center gap-1 px-3 py-1.5 text-sm rounded-lg border border-gray-300 text-gray-800 hover:bg-gray-50"
          >
            <PlusIcon className="w-4 h-4" />
            New prompt
          </button>
        )}
      </PageHeader>

      {offline && (
        <p className="mb-4 text-sm text-gray-500">Offline: showing the built-in prompts. Changes need a connection.</p>
      )}
      {actionError && <p className="mb-4 text-sm text-red-700">{actionError}</p>}

      {adding && (
        <NewPromptForm
          initialCategory={filter === 'essay' || filter === 'evening' ? filter : 'daily'}
          onAdd={add}
          onCancel={() => setAdding(false)}
        />
      )}

      <section className="rounded-xl border border-gray-200 p-4 sm:p-5 mb-5" aria-label="Surprise me">
        <p className="text-xs text-gray-500">
          Surprise me · daily and essay prompts, skipping any used in the last {AVOID_USED_WITHIN_DAYS} days
        </p>
        <p className="mt-2 text-lg sm:text-xl leading-snug text-gray-900 min-h-[3rem]">
          {surprise?.text ?? 'No prompts to pick from.'}
        </p>
        <div className="mt-3 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setSurprise(pickSurprise(surprise?.id))}
            disabled={!surprise}
            className="px-3 py-2 text-sm rounded-lg border border-gray-300 text-gray-800 hover:bg-gray-50 disabled:opacity-40"
          >
            Another
          </button>
          <button
            type="button"
            onClick={() => surprise && write(surprise)}
            disabled={!surprise}
            className="px-4 py-2 text-sm rounded-lg bg-jade-600 text-white hover:bg-jade-700 disabled:opacity-40"
          >
            Write about this
          </button>
        </div>
      </section>

      <div className="flex flex-wrap gap-2 mb-3" role="tablist" aria-label="Filter prompts">
        {FILTERS.map(({ id, label }) => {
          const selected = filter === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => {
                setFilter(id);
                setConfirmingRestore(false);
              }}
              className={`flex items-center gap-1 px-3 py-1 text-sm rounded-full border ${
                selected ? 'bg-jade-600 border-jade-600 text-white' : 'border-gray-300 text-gray-700 hover:bg-gray-50'
              }`}
            >
              {id === 'starred' && <StarIcon className="w-3.5 h-3.5" />}
              {label}
              {id !== 'all' && <span className={selected ? 'text-white/80' : 'text-gray-400'}>· {countFor(id, prompts)}</span>}
            </button>
          );
        })}
      </div>

      <div className="relative mb-4">
        <SearchIcon className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search prompts"
          aria-label="Search prompts"
          className="w-full rounded-lg border border-gray-300 pl-9 pr-3 py-2 text-[15px] text-gray-900 placeholder:text-gray-400 focus:outline-none focus:border-jade-600"
        />
      </div>

      {filter === 'evening' && (
        <p className="mb-3 text-sm text-gray-500">The questions End of day asks, in this order. Hide one to leave it out.</p>
      )}

      {visible.length > 0 ? (
        <ul className="rounded-xl border border-gray-200 divide-y divide-gray-100">
          {visible.map((prompt, index) => (
            <PromptRow
              key={prompt.id}
              prompt={prompt}
              readOnly={offline}
              onToggleStar={() => void update(prompt, { starred: !prompt.starred })}
              onSaveText={(text) => update(prompt, { text })}
              onSetHidden={(hidden) => void update(prompt, { hidden })}
              onDelete={() => void remove(prompt)}
              onWrite={prompt.category === 'evening' ? undefined : () => write(prompt)}
              reorder={
                canReorder
                  ? {
                      canUp: index > 0,
                      canDown: index < visible.length - 1,
                      onUp: () => void move(visible, index, -1),
                      onDown: () => void move(visible, index, 1),
                    }
                  : undefined
              }
            />
          ))}
        </ul>
      ) : (
        <p className="py-8 text-center text-sm text-gray-500">
          {query.trim() ? 'No prompts match that search.' : filter === 'hidden' ? 'Nothing hidden.' : 'No prompts here yet.'}
        </p>
      )}

      {filter === 'hidden' && !offline && (
        <div className="mt-6 flex flex-wrap items-center gap-2 text-sm">
          {confirmingRestore ? (
            <>
              <span className="text-gray-700">Unhide every built-in and undo your edits to them?</span>
              <button
                type="button"
                onClick={() => setConfirmingRestore(false)}
                className="px-3 py-1.5 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void restoreBuiltins()}
                className="px-3 py-1.5 rounded-lg bg-jade-600 text-white hover:bg-jade-700"
              >
                Restore
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmingRestore(true)}
              className="text-gray-500 hover:text-gray-800 hover:underline underline-offset-2"
            >
              Restore built-ins
            </button>
          )}
        </div>
      )}
    </div>
  );
}
