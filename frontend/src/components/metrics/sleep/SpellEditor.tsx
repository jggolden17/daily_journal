import type { ReactNode } from "react";
import { TimeInput12h } from "../../ui/TimeInput12h";
import type { SpellFormEntry } from "../metricsPopupPayload";

interface SpellEditorProps {
  title: string;
  fromLabel: string;
  toLabel: string;
  entry: SpellFormEntry;
  onFrom: (time: string) => void;
  onTo: (time: string) => void;
  onRemove: () => void;
  children?: ReactNode;
}

/** A nap or an awake period: its two times, Remove, and whatever else the caller adds below. */
export function SpellEditor({ title, fromLabel, toLabel, entry, onFrom, onTo, onRemove, children }: SpellEditorProps) {
  return (
    <div className="mt-3 p-3 border border-gray-200 rounded-md space-y-2 bg-gray-50">
      <div className="flex justify-between items-center">
        <span className="text-xs font-medium text-gray-600">{title}</span>
        <button
          type="button"
          onClick={onRemove}
          className="min-h-[36px] px-3 text-sm text-red-600 border border-red-200 rounded-md hover:bg-red-50"
        >
          Remove
        </button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="block text-xs text-gray-500">{fromLabel}</label>
          <TimeInput12h value={entry.fromTime} onChange={onFrom} className="text-sm" />
        </div>
        <div>
          <label className="block text-xs text-gray-500">{toLabel}</label>
          <TimeInput12h value={entry.toTime} onChange={onTo} className="text-sm" />
        </div>
      </div>
      {children}
    </div>
  );
}

/** Whether you left bed: stayed means one sleep with an awake period, got up means what follows is a nap. */
export function BedChoice({ stayed, onChange }: { stayed: boolean; onChange: (stayed: boolean) => void }) {
  const option = (value: boolean, label: string) => (
    <button
      type="button"
      aria-pressed={stayed === value}
      onClick={() => stayed !== value && onChange(value)}
      className={`flex-1 min-h-[36px] px-3 text-sm font-medium transition-colors ${
        stayed === value ? "bg-jade-600 text-white" : "bg-white text-gray-700 hover:bg-gray-50"
      }`}
    >
      {label}
    </button>
  );
  return (
    <div role="group" aria-label="Did you get up?" className="flex rounded-md overflow-hidden border border-gray-300 divide-x divide-gray-300">
      {option(true, "Stayed in bed")}
      {option(false, "Got up")}
    </div>
  );
}
