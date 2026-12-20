import { useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { formatDisplayDate, getPreviousDay, getNextDay } from '../../utils/dateFormatting';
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
  currentDate: string; // YYYY-MM-DD format
  syncStatus?: SyncStatus;
  hasUnsavedChanges?: boolean;
  /** Today's page only: the chevron that opens the status shelf. */
  shelf?: ShelfToggle;
}

export function DateHeader({ currentDate, syncStatus, hasUnsavedChanges = false, shelf }: DateHeaderProps) {
  const navigate = useNavigate();
  const [isCalendarOpen, setIsCalendarOpen] = useState(false);
  const dateButtonRef = useRef<HTMLButtonElement>(null);

  const formattedDate = formatDisplayDate(currentDate);

  const handlePreviousDay = () => {
    const previous = getPreviousDay(currentDate);
    navigate(`/day/${previous}`);
  };

  const handleNextDay = () => {
    const next = getNextDay(currentDate);
    navigate(`/day/${next}`);
  };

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
          <div className="flex items-center gap-1">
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
              aria-label="Previous day"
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
              aria-label="Next day"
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
        selectedDate={currentDate}
      />
    </>
  );
}
