import { useState } from 'react';
import type { ReflectionType } from '../../types/reflections';
import { DEFAULT_TEMPLATE, loadTemplate, saveTemplate } from '../../utils/reflectionContent';

interface TemplateEditorProps {
  type: ReflectionType;
  onSaved: (template: string) => void;
}

/** A quiet "Edit template" link that opens a small box for the headings new reflections start with. */
export function TemplateEditor({ type, onSaved }: TemplateEditorProps) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const noun = type === 'weekly' ? 'weekly' : 'monthly';

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => {
          setDraft(loadTemplate(type));
          setOpen(true);
        }}
        className="text-xs text-gray-400 hover:text-gray-600 underline-offset-2 hover:underline"
      >
        Edit template
      </button>
    );
  }

  return (
    <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
      <label htmlFor={`template-${type}`} className="block text-sm font-medium text-gray-800">
        Template for new {noun} reflections
      </label>
      <p className="text-xs text-gray-500 mt-0.5 mb-2">
        One heading per line, starting with ##. Saved on this device; reflections already written keep their own
        headings.
      </p>
      <textarea
        id={`template-${type}`}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        rows={5}
        className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 font-mono text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-jade-600/30"
      />
      <div className="mt-2 flex items-center gap-2">
        <button
          type="button"
          onClick={() => {
            onSaved(saveTemplate(type, draft));
            setOpen(false);
          }}
          className="min-h-[36px] px-3 rounded-md bg-jade-600 text-white text-sm font-medium hover:bg-jade-700"
        >
          Save template
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="min-h-[36px] px-3 rounded-md text-sm text-gray-600 hover:bg-gray-100"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={() => setDraft(DEFAULT_TEMPLATE)}
          className="ml-auto text-xs text-gray-500 hover:text-gray-700"
        >
          Reset to default
        </button>
      </div>
    </div>
  );
}
