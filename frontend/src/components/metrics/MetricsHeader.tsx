import { Link, NavLink } from 'react-router-dom';
import type { ReactNode } from 'react';
import { PageHeader } from '../layout/PageHeader';

const TABS = [
  { to: '/metrics', label: 'Overview', end: true },
  { to: '/metrics/sleep', label: 'Sleep', end: false },
  { to: '/metrics/patterns', label: 'Patterns', end: false },
] as const;

/** Title, the Overview / Sleep / Patterns tabs and, optionally, the page's range control. */
export function MetricsHeader({ controls }: { controls?: ReactNode }) {
  return (
    <div className="mb-5">
      <PageHeader title="Metrics">
        <Link to="/metrics/grid" className="px-3 py-1.5 text-sm text-gray-600 border border-gray-200 rounded-md hover:bg-gray-50">
          Edit in bulk
        </Link>
      </PageHeader>
      <div className="flex flex-wrap items-start justify-between gap-3 -mt-1">
        <nav className="flex gap-5 border-b border-gray-100 w-full sm:w-auto" aria-label="Metrics pages">
          {TABS.map((t) => (
            <NavLink
              key={t.to}
              to={t.to}
              end={t.end}
              className={({ isActive }) =>
                `pb-2 -mb-px text-sm border-b-2 transition-colors ${
                  isActive ? 'border-jade-600 text-gray-900 font-medium' : 'border-transparent text-gray-500 hover:text-gray-800'
                }`
              }
            >
              {t.label}
            </NavLink>
          ))}
        </nav>
        {controls}
      </div>
    </div>
  );
}
