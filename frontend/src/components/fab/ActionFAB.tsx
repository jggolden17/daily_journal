import { useState } from 'react';

interface ActionFABProps {
  onOpenMetrics: () => void;
  onOpenPrompt: () => void;
  onOpenReflection: () => void;
}

function PlusIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="w-6 h-6"
    >
      <line x1="12" y1="5" x2="12" y2="19" />
      <line x1="5" y1="12" x2="19" y2="12" />
    </svg>
  );
}

function MetricsIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="w-6 h-6"
    >
      <polyline points="23 6 13.5 15.5 8.5 10.5 1 18" />
      <polyline points="17 6 23 6 23 12" />
    </svg>
  );
}

function LightBulbIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="w-6 h-6"
    >
      <path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5" />
      <path d="M9 18h6" />
      <path d="M10 22h4" />
    </svg>
  );
}

function RefreshIcon() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="w-6 h-6"
    >
      <path d="M3 12a9 9 0 0 1 9-9c2.5 0 4.8 1 6.4 2.6" />
      <path d="M21 3v6h-6" />
      <path d="M21 12a9 9 0 0 1-9 9 9 9 0 0 1-6.4-2.6" />
      <path d="M3 21v-6h6" />
    </svg>
  );
}

const fabBase =
  'w-14 h-14 rounded-full shadow-lg flex items-center justify-center flex-shrink-0';
const mainFab = 'bg-blue-600 text-white hover:bg-blue-700 transition-colors';
const childFab = 'bg-blue-500 text-white hover:bg-blue-600';

export function ActionFAB({ onOpenMetrics, onOpenPrompt, onOpenReflection }: ActionFABProps) {
  const [expanded, setExpanded] = useState(false);

  const handleOpenMetrics = () => {
    setExpanded(false);
    onOpenMetrics();
  };

  const handleOpenPrompt = () => {
    setExpanded(false);
    onOpenPrompt();
  };

  const handleOpenReflection = () => {
    setExpanded(false);
    onOpenReflection();
  };

  const metricsClassName = `absolute right-0 origin-bottom ${fabBase} ${childFab} transition-all duration-200 ease-out ${
    expanded
      ? '[transform:translateY(0)_scale(1)] opacity-100 pointer-events-auto'
      : '[transform:translateY(14.25rem)_scale(0.5)] opacity-0 pointer-events-none'
  }`;
  const reflectionClassName = `absolute right-0 origin-bottom ${fabBase} ${childFab} transition-all duration-200 ease-out ${
    expanded
      ? '[transform:translateY(0)_scale(1)] opacity-100 pointer-events-auto'
      : '[transform:translateY(9.5rem)_scale(0.5)] opacity-0 pointer-events-none'
  }`;
  const promptClassName = `absolute right-0 origin-bottom ${fabBase} ${childFab} transition-all duration-200 ease-out ${
    expanded
      ? '[transform:translateY(0)_scale(1)] opacity-100 pointer-events-auto'
      : '[transform:translateY(4.75rem)_scale(0.5)] opacity-0 pointer-events-none'
  }`;

  return (
    <div className="fixed bottom-6 right-6 z-30 flex flex-col items-end">
      {/* Child buttons: emerge from main FAB when expanded (rise + scale + fade in) */}
      <button
        type="button"
        onClick={handleOpenMetrics}
        aria-label="Open metrics"
        className={metricsClassName}
        style={{ bottom: 'calc(100% + 10.75rem)' }}
      >
        <MetricsIcon />
      </button>
      <button
        type="button"
        onClick={handleOpenReflection}
        aria-label="Open reflections"
        className={reflectionClassName}
        style={{ bottom: 'calc(100% + 6rem)' }}
      >
        <RefreshIcon />
      </button>
      <button
        type="button"
        onClick={handleOpenPrompt}
        aria-label="Open prompt"
        className={promptClassName}
        style={{ bottom: 'calc(100% + 1.25rem)' }}
      >
        <LightBulbIcon />
      </button>
      {/* Main FAB: plus icon, toggles expanded */}
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-label={expanded ? 'Close menu' : 'Open menu'}
        aria-expanded={expanded}
        className={`relative ${fabBase} ${mainFab} transition-transform duration-200 ${expanded ? 'rotate-45' : ''}`}
      >
        <PlusIcon />
      </button>
    </div>
  );
}
