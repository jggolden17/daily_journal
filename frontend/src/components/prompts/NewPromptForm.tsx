import { useState } from 'react';
import type { PromptCategory } from '../../api/prompts';
import { CATEGORY_LABELS } from './promptFormat';

interface NewPromptFormProps {
  initialCategory: PromptCategory;
  onAdd: (input: { text: string; category: PromptCategory }) => Promise<boolean>;
  onCancel: () => void;
}

/** Inline form for adding one of the user's own prompts or end-of-day questions. */
export function NewPromptForm({ initialCategory, onAdd, onCancel }: NewPromptFormProps) {
  const [text, setText] = useState('');
  const [category, setCategory] = useState<PromptCategory>(initialCategory);
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;
    setSaving(true);
    const ok = await onAdd({ text: trimmed, category });
    setSaving(false);
    if (ok) setText('');
  };

  return (
    <form onSubmit={(e) => void submit(e)} className="rounded-xl border border-gray-200 p-4 mb-4">
      <label className="block text-sm font-medium text-gray-800 mb-1" htmlFor="new-prompt-text">
        New prompt
      </label>
      <textarea
        id="new-prompt-text"
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={2}
        maxLength={1000}
        autoFocus
        placeholder="A question to write about"
        className="w-full rounded-lg border border-gray-300 px-3 py-2 text-[15px] text-gray-900 placeholder:text-gray-400 focus:outline-none focus:border-jade-600"
      />
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label className="text-sm text-gray-600" htmlFor="new-prompt-category">
          Category
        </label>
        <select
          id="new-prompt-category"
          value={category}
          onChange={(e) => setCategory(e.target.value as PromptCategory)}
          className="rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-sm text-gray-800"
        >
          {(Object.keys(CATEGORY_LABELS) as PromptCategory[]).map((c) => (
            <option key={c} value={c}>
              {CATEGORY_LABELS[c]}
            </option>
          ))}
        </select>
        <div className="ml-auto flex gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-3 py-1.5 text-sm rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || !text.trim()}
            className="px-3 py-1.5 text-sm rounded-lg bg-jade-600 text-white hover:bg-jade-700 disabled:opacity-40"
          >
            Add
          </button>
        </div>
      </div>
    </form>
  );
}
