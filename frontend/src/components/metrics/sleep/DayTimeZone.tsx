import { useState } from "react";
import { allZones, deviceZoneIfDifferent, HOME_ZONE, zoneCity } from "../../../utils/dayZone";

/** Where the day was spent: one quiet line until opened, or until the device is on another clock. */
export function DayTimeZone({ date, timezone, onChange }: { date: string; timezone: string | null; onChange: (zone: string | null) => void }) {
  const [open, setOpen] = useState(false);
  const zone = timezone ?? HOME_ZONE;
  const device = timezone == null ? deviceZoneIfDifferent(date, zone) : null;
  const choose = (next: string) => {
    onChange(next === HOME_ZONE ? null : next);
    setOpen(false);
  };

  return (
    <div className="text-xs text-gray-500">
      {open ? (
        <select
          autoFocus
          aria-label="Time zone for this day"
          value={zone}
          onChange={(e) => choose(e.target.value)}
          className="w-full px-3 py-2 text-sm border border-gray-300 rounded-md bg-white text-gray-900"
        >
          {allZones().map((z) => (
            <option key={z} value={z}>
              {z.replace(/_/g, " ")}
            </option>
          ))}
        </select>
      ) : (
        <p>
          Times are in {zoneCity(zone)} time ·{" "}
          <button type="button" onClick={() => setOpen(true)} className="py-1 underline-offset-2 hover:underline hover:text-jade-600">
            change
          </button>
        </p>
      )}
      {device && !open && (
        <button type="button" onClick={() => choose(device)} className="mt-1 min-h-[36px] px-3 text-sm text-jade-700 border border-jade-600 rounded-md hover:bg-jade-50">
          Use {zoneCity(device)} time for this day
        </button>
      )}
    </div>
  );
}
