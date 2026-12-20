import { useEffect, useRef, useState } from 'react';
import type { Prompt } from '../../api/prompts';
import { ChevronLeftIcon, StarIcon } from '../ui/icons';
import { CATEGORY_LABELS, usageLabel } from './promptFormat';

interface Reorder {
  canUp: boolean;
  canDown: boolean;
  onUp: () => void;
  onDown: () => void;
}

interface PromptRowProps {
  prompt: Prompt;
  /** Read-only (offline built-ins). */
  readOnly: boolean;
  onToggleStar: () => void;
  onSaveText: (text: string) => Promise<boolean>;
  onSetHidden: (hidden: boolean) => void;
  onDelete: () => void;
  /** Omitted for end-of-day questions, which belong to the end-of-day flow. */
  onWrite?: () => void;
  /** End-of-day questions: up/down in place of the star. */
  reorder?: Reorder;
}

function DotsIcon() {
  return (
    <svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor" aria-hidden="true">
      <circle cx="5" cy="12" r="1.6" />
      <circle cx="12" cy="12" r="1.6" />
      <circle cx="19" cy="12" r="1.6" />
    </svg>
  );
}

function metaLine(prompt: Prompt): string {
  const parts = [CATEGORY_LABELS[prompt.category]];
  if (!prompt.builtin) parts.push('mine');
  if (prompt.category !== 'evening') parts.push(usageLabel(prompt));
  if (prompt.hidden) parts.push('hidden');
  return parts.join(' · ');
}

/** One prompt in the prompts page list: star, text, usage, and an overflow menu with edit/hide/delete. */
export function PromptRow({
  prompt,
  readOnly,
  onToggleStar,
  onSaveText,
  onSetHidden,
  onDelete,
  onWrite,
  reorder,
}: PromptRowProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(prompt.text);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [saving, setSaving] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', escape);
    };
  }, [menuOpen]);

  const startEdit = () => {
    setDraft(prompt.text);
    setEditing(true);
    setMenuOpen(false);
  };

  const save = async () => {
    const text = draft.trim();
    if (!text) return;
    if (text === prompt.text) {
      setEditing(false);
      return;
    }
    setSaving(true);
    const ok = await onSaveText(text);
    setSaving(false);
    if (ok) setEditing(false);
  };

  const menuItem = 'block w-full text-left px-3 py-2 text-sm text-gray-700 hover:bg-gray-50';

  return (
    <li className={`flex gap-3 px-4 py-3 ${prompt.hidden ? 'bg-gray-50/60' : ''}`}>
      <div className="pt-0.5 shrink-0">
        {reorder ? (
          <div className="flex flex-col -my-1">
            <button
              type="button"
              onClick={reorder.onUp}
              disabled={readOnly || !reorder.canUp}
              className="p-0.5 text-gray-400 hover:text-gray-800 disabled:opacity-25"
              aria-label="Move up"
            >
              <ChevronLeftIcon className="w-4 h-4 rotate-90" />
            </button>
            <button
              type="button"
              onClick={reorder.onDown}
              disabled={readOnly || !reorder.canDown}
              className="p-0.5 text-gray-400 hover:text-gray-800 disabled:opacity-25"
              aria-label="Move down"
            >
              <ChevronLeftIcon className="w-4 h-4 -rotate-90" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onToggleStar}
            disabled={readOnly}
            className={`p-0.5 -m-0.5 ${prompt.starred ? 'text-jade-500' : 'text-gray-300 hover:text-gray-500'}`}
            aria-label={prompt.starred ? 'Unstar' : 'Star'}
            aria-pressed={prompt.starred}
          >
            <StarIcon filled={prompt.starred} />
          </button>
        )}
      </div>

      <div className="flex-1 min-w-0">
        {editing ? (
          <div>
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              rows={3}
              maxLength={1000}
              autoFocus
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-[15px] text-gray-900 focus:outline-none focus:border-jade-600"
              aria-label="Prompt text"
            />
            {prompt.builtin && (
              <p className="mt-1 text-xs text-gray-500">Built-in: Restore built-ins (under Hidden) brings back the original.</p>
            )}
            <div className="mt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="px-3 py-1.5 text-sm rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void save()}
                disabled={saving || !draft.trim()}
                className="px-3 py-1.5 text-sm rounded-lg bg-jade-600 text-white hover:bg-jade-700 disabled:opacity-40"
              >
                Save
              </button>
            </div>
          </div>
        ) : (
          <>
            <p className={`text-[15px] leading-snug ${prompt.hidden ? 'text-gray-500' : 'text-gray-900'}`}>{prompt.text}</p>
            <p className="mt-1 text-xs text-gray-500">{metaLine(prompt)}</p>
            {confirmingDelete && (
              <div className="mt-2 flex items-center gap-2 text-sm">
                <span className="text-gray-700">Delete this prompt?</span>
                <button
                  type="button"
                  onClick={() => setConfirmingDelete(false)}
                  className="px-2.5 py-1 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={onDelete}
                  className="px-2.5 py-1 rounded-lg bg-gray-900 text-white hover:bg-gray-700"
                >
                  Delete
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {!editing && (
        <div className="shrink-0 flex items-start gap-1">
          {onWrite && !prompt.hidden && (
            <button
              type="button"
              onClick={onWrite}
              className="hidden sm:block px-3 py-1 text-sm rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50"
            >
              Write
            </button>
          )}
          {!readOnly && (
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((open) => !open)}
                className="p-1 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100"
                aria-label="More actions"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
              >
                <DotsIcon />
              </button>
              {menuOpen && (
                <div role="menu" className="absolute right-0 top-8 z-20 w-36 rounded-lg border border-gray-200 bg-white py-1 shadow-lg">
                  {onWrite && !prompt.hidden && (
                    <button type="button" role="menuitem" className={`${menuItem} sm:hidden`} onClick={onWrite}>
                      Write about this
                    </button>
                  )}
                  <button type="button" role="menuitem" className={menuItem} onClick={startEdit}>
                    Edit
                  </button>
                  {(prompt.builtin || prompt.hidden) && (
                    <button
                      type="button"
                      role="menuitem"
                      className={menuItem}
                      onClick={() => {
                        setMenuOpen(false);
                        onSetHidden(!prompt.hidden);
                      }}
                    >
                      {prompt.hidden ? 'Unhide' : 'Hide'}
                    </button>
                  )}
                  {!prompt.builtin && (
                    <button
                      type="button"
                      role="menuitem"
                      className={menuItem}
                      onClick={() => {
                        setMenuOpen(false);
                        setConfirmingDelete(true);
                      }}
                    >
                      Delete
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </li>
  );
}
