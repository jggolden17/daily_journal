import { useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { formatDisplayDate } from '../../utils/dateFormatting';
import { nextStop, previousStop, stopPath, type Stop } from '../../utils/journalSequence';
import { formatMonthName, formatShortRange } from '../../utils/reflectionDates';
import { CalendarPopup } from '../calendar/CalendarPopup';
import { SyncIcon } from '../ui/SyncIcon';
import type { SyncStatus } from '../../sync';
import { MenuButton } from './NavDrawer';
import { ChevronRightIcon } from '../ui/icons';

export interface ShelfToggle {
  open: boolean;
  onToggle: () => void;
  /** Something needs filling in: the chevron takes the accent colour. */
  attention: boolean;
}

interface DateHeaderProps {
  /** The day, week or month shown; the arrows go to the stops either side of it. */
  stop: Stop;
  syncStatus?: SyncStatus;
  hasUnsavedChanges?: boolean;
  /** Today's page only: the chevron that opens the status shelf. */
  shelf?: ShelfToggle;
}

function stopTitle(stop: Stop): string {
  if (stop.kind === 'day') return formatDisplayDate(stop.date);
  const year = stop.endDate.slice(0, 4);
  if (stop.kind === 'week') return `Week · ${formatShortRange(stop.startDate, stop.endDate)} ${year}`;
  return `${formatMonthName(stop.startDate)} ${year}`;
}

const KIND_LABEL = { week: 'Weekly reflection', month: 'Monthly reflection' } as const;

export function DateHeader({ stop, syncStatus, hasUnsavedChanges = false, shelf }: DateHeaderProps) {
  const navigate = useNavigate();
  const [isCalendarOpen, setIsCalendarOpen] = useState(false);
  const dateButtonRef = useRef<HTMLButtonElement>(null);

  const formattedDate = stopTitle(stop);
  const calendarDate = stop.kind === 'day' ? stop.date : stop.startDate;

  const handlePreviousDay = () => navigate(stopPath(previousStop(stop)));
  const handleNextDay = () => navigate(stopPath(nextStop(stop)));

  const handleDateClick = () => {
    setIsCalendarOpen(true);
  };

  const handleCloseCalendar = () => {
    setIsCalendarOpen(false);
  };

  return (
    <>
      <div className="flex items-start gap-2 mb-6 pb-1 border-b border-gray-200">
        <MenuButton className="mt-0.5" />
        {/* Date and arrows section */}
        <div className="flex flex-col items-start gap-1">
          <div className="flex flex-wrap items-center gap-1">
            {/* Date display - clickable */}
            <button
              ref={dateButtonRef}
              onClick={handleDateClick}
              className="text-xl font-semibold text-gray-900 hover:text-jade-600 transition-colors cursor-pointer"
              type="button"
              aria-label="Select date"
            >
              {formattedDate}
            </button>
            {stop.kind !== 'day' && (
              <span className="ml-1 rounded-full border border-jade-200 bg-jade-100 px-2 py-px text-[11px] font-semibold text-jade-600 whitespace-nowrap">
                {KIND_LABEL[stop.kind]}
              </span>
            )}
            {shelf && (
              <button
                type="button"
                onClick={shelf.onToggle}
                aria-expanded={shelf.open}
                aria-controls="today-shelf"
                aria-label={shelf.attention ? 'Show today (something to fill in)' : 'Show today'}
                className={`p-1 rounded-md transition-colors ${
                  shelf.attention ? 'text-jade-600 bg-jade-100 hover:bg-jade-200' : 'text-gray-400 hover:text-gray-700 hover:bg-gray-100'
                }`}
              >
                <ChevronRightIcon className={`w-4 h-4 transition-transform duration-200 ${shelf.open ? 'rotate-90' : ''}`} />
              </button>
            )}
          </div>

          {/* Navigation arrows */}
          <div className="flex items-center gap-1">
            <button
              onClick={handlePreviousDay}
              className="p-1.5 hover:bg-gray-100 rounded transition-colors"
              type="button"
              aria-label="Previous"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                className="h-3.5 w-3.5 text-gray-700"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
              </svg>
            </button>
            <button
              onClick={handleNextDay}
              className="p-1.5 hover:bg-gray-100 rounded transition-colors"
              type="button"
              aria-label="Next"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                className="h-3.5 w-3.5 text-gray-700"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
              </svg>
            </button>
          </div>
        </div>

        {/* Sync icon */}
        <div className="ml-auto flex items-center">
          <SyncIcon status={syncStatus ?? { state: 'synced', pending: 0 }} hasUnsavedChanges={hasUnsavedChanges} />
        </div>
      </div>

      {/* Calendar popup */}
      <CalendarPopup
        isOpen={isCalendarOpen}
        onClose={handleCloseCalendar}
        selectedDate={calendarDate}
      />
    </>
  );
}
