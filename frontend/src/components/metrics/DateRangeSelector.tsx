import { useState, useRef, useEffect } from 'react';

export type DateRangePreset = '7d' | '30d' | '90d' | '1y' | 'max' | 'custom';

interface DateRange {
  from: string;
  to: string;
}

interface DateRangeSelectorProps {
  dateRange: DateRange;
  onChange: (from: string, to: string) => void;
  earliestDate?: string | null;
}

export function DateRangeSelector({
  dateRange,
  onChange,
  earliestDate,
}: DateRangeSelectorProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [showCustomModal, setShowCustomModal] = useState(false);
  const [customFrom, setCustomFrom] = useState(dateRange.from);
  const [customTo, setCustomTo] = useState(dateRange.to);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  // Calculate what preset is currently selected
  const getCurrentPresetLabel = (): string => {
    const today = new Date().toISOString().split('T')[0];
    const fromDate = new Date(dateRange.from);
    const toDate = new Date(dateRange.to);
    const daysDiff = Math.round(
      (toDate.getTime() - fromDate.getTime()) / (1000 * 60 * 60 * 24)
    );

    // Check if "to" is today
    if (dateRange.to === today) {
      if (daysDiff === 6) return 'Last 7d';
      if (daysDiff === 29) return 'Last 30d';
      if (daysDiff === 89) return 'Last 90d';
      if (daysDiff === 364 || daysDiff === 365) return 'Last 1 year';
    }

    // Check if it's max (earliest to today)
    if (earliestDate && dateRange.from === earliestDate && dateRange.to === today) {
      return 'Max';
    }

    // Otherwise it's custom
    return `${dateRange.from} to ${dateRange.to}`;
  };

  const handlePresetClick = (preset: DateRangePreset) => {
    const today = new Date();
    const to = today.toISOString().split('T')[0];

    if (preset === 'custom') {
      setCustomFrom(dateRange.from);
      setCustomTo(dateRange.to);
      setShowCustomModal(true);
      setIsOpen(false);
      return;
    }

    let from: string;

    switch (preset) {
      case '7d': {
        const date = new Date(today);
        date.setDate(date.getDate() - 6);
        from = date.toISOString().split('T')[0];
        break;
      }
      case '30d': {
        const date = new Date(today);
        date.setDate(date.getDate() - 29);
        from = date.toISOString().split('T')[0];
        break;
      }
      case '90d': {
        const date = new Date(today);
        date.setDate(date.getDate() - 89);
        from = date.toISOString().split('T')[0];
        break;
      }
      case '1y': {
        const date = new Date(today);
        date.setFullYear(date.getFullYear() - 1);
        from = date.toISOString().split('T')[0];
        break;
      }
      case 'max':
        from = earliestDate || to;
        break;
      default:
        return;
    }

    onChange(from, to);
    setIsOpen(false);
  };

  const handleCustomSave = () => {
    onChange(customFrom, customTo);
    setShowCustomModal(false);
  };

  return (
    <>
      <div className="relative inline-block" ref={dropdownRef}>
        <button
          onClick={() => setIsOpen(!isOpen)}
          className="px-4 py-2 border border-gray-300 rounded-md bg-white hover:bg-gray-50 transition-colors text-sm font-medium text-gray-700 flex items-center gap-2"
        >
          {getCurrentPresetLabel()}
          <svg
            className={`w-4 h-4 transition-transform ${isOpen ? 'rotate-180' : ''}`}
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M19 9l-7 7-7-7"
            />
          </svg>
        </button>

        {isOpen && (
          <div className="absolute top-full left-0 mt-1 bg-white border border-gray-200 rounded-md shadow-lg z-10 min-w-[160px]">
            <button
              onClick={() => handlePresetClick('7d')}
              className="w-full px-4 py-2 text-left text-sm hover:bg-gray-50 transition-colors"
            >
              Last 7d
            </button>
            <button
              onClick={() => handlePresetClick('30d')}
              className="w-full px-4 py-2 text-left text-sm hover:bg-gray-50 transition-colors"
            >
              Last 30d
            </button>
            <button
              onClick={() => handlePresetClick('90d')}
              className="w-full px-4 py-2 text-left text-sm hover:bg-gray-50 transition-colors"
            >
              Last 90d
            </button>
            <button
              onClick={() => handlePresetClick('1y')}
              className="w-full px-4 py-2 text-left text-sm hover:bg-gray-50 transition-colors"
            >
              Last 1 year
            </button>
            <button
              onClick={() => handlePresetClick('max')}
              className="w-full px-4 py-2 text-left text-sm hover:bg-gray-50 transition-colors"
              disabled={!earliestDate}
            >
              Max
            </button>
            <div className="border-t border-gray-200" />
            <button
              onClick={() => handlePresetClick('custom')}
              className="w-full px-4 py-2 text-left text-sm hover:bg-gray-50 transition-colors"
            >
              Custom...
            </button>
          </div>
        )}
      </div>

      {/* Custom Date Range Modal */}
      {showCustomModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg shadow-xl p-6 max-w-md w-full mx-4">
            <h3 className="text-lg font-semibold mb-4">Custom Date Range</h3>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  From
                </label>
                <input
                  type="date"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  To
                </label>
                <input
                  type="date"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md"
                />
              </div>
            </div>
            <div className="flex gap-3 mt-6">
              <button
                onClick={() => setShowCustomModal(false)}
                className="flex-1 px-4 py-2 border border-gray-300 rounded-md hover:bg-gray-50 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleCustomSave}
                className="flex-1 px-4 py-2 bg-jade-600 text-white rounded-md hover:bg-jade-700 transition-colors"
              >
                Apply
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
