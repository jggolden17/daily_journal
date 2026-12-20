// Per-device app settings, kept in localStorage. Nothing here is private.
import { useCallback, useEffect, useState } from 'react';

export interface AppSettings {
  /** The check-in is the morning one before this hour (0-23). */
  morningUntilHour: number;
  /** The check-in is the end-of-day one from this hour (0-23). */
  eveningFromHour: number;
  /** Leave paid productivity out of check-ins on Saturdays and Sundays. */
  skipPaidAtWeekends: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  morningUntilHour: 12,
  eveningFromHour: 18,
  skipPaidAtWeekends: true,
};

const STORAGE_KEY = 'journal.settings.v1';
const CHANGE_EVENT = 'journal-settings-change';

/** Read settings, falling back to defaults for anything missing or unreadable. */
export function loadSettings(): AppSettings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<AppSettings>) } : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AppSettings): void {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** Current settings plus a setter; every user of the hook sees changes at once. */
export function useSettings(): [AppSettings, (patch: Partial<AppSettings>) => void] {
  const [settings, setSettings] = useState<AppSettings>(loadSettings);
  useEffect(() => {
    const onChange = () => setSettings(loadSettings());
    window.addEventListener(CHANGE_EVENT, onChange);
    window.addEventListener('storage', onChange);
    return () => {
      window.removeEventListener(CHANGE_EVENT, onChange);
      window.removeEventListener('storage', onChange);
    };
  }, []);
  const update = useCallback((patch: Partial<AppSettings>) => saveSettings({ ...loadSettings(), ...patch }), []);
  return [settings, update];
}

export type CheckInKind = 'morning' | 'day' | 'evening';

/** Which check-in fits the time of day under the given settings. */
export function checkInKindAt(date: Date, settings: AppSettings): CheckInKind {
  const hour = date.getHours();
  if (hour < settings.morningUntilHour) return 'morning';
  if (hour >= settings.eveningFromHour) return 'evening';
  return 'day';
}
