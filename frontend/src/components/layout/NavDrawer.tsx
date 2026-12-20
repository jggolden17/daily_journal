import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { BulbIcon, CalendarIcon, ChartIcon, CloseIcon, GearIcon, MenuIcon, PenIcon, ReflectIcon } from '../ui/icons';

// The app's sections live in a side drawer that is hidden by default and opened from a small
// button beside the date (day pages) or the page title (everything else), on phone and desktop.

interface NavContextValue {
  open: () => void;
}

const NavContext = createContext<NavContextValue>({ open: () => undefined });

const SECTIONS = [
  { to: '/', label: 'Today', Icon: PenIcon, end: true },
  { to: '/calendar', label: 'Calendar', Icon: CalendarIcon, end: false },
  { to: '/metrics', label: 'Metrics', Icon: ChartIcon, end: false },
  { to: '/reflections', label: 'Reflections', Icon: ReflectIcon, end: false },
  { to: '/prompts', label: 'Prompts', Icon: BulbIcon, end: false },
] as const;

export function NavProvider({ children }: { children: ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const open = useCallback(() => setIsOpen(true), []);
  const close = useCallback(() => setIsOpen(false), []);
  const value = useMemo(() => ({ open }), [open]);
  // The layout survives route changes, so close the drawer whenever the route changes.
  const { pathname } = useLocation();
  useEffect(() => setIsOpen(false), [pathname]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOpen, close]);

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-3 px-3 py-2.5 rounded-lg text-[15px] transition-colors ${
      isActive ? 'bg-jade-100 text-jade-700 font-medium' : 'text-gray-700 hover:bg-gray-50'
    }`;

  return (
    <NavContext.Provider value={value}>
      {children}
      <div className={`fixed inset-0 z-50 ${isOpen ? '' : 'pointer-events-none'}`} aria-hidden={!isOpen}>
        <div
          className={`absolute inset-0 bg-black/20 transition-opacity duration-200 ${isOpen ? 'opacity-100' : 'opacity-0'}`}
          onClick={close}
        />
        <nav
          className={`absolute top-0 left-0 h-full w-64 bg-white flex flex-col transition-transform duration-200 ${
            isOpen ? 'translate-x-0 shadow-xl' : '-translate-x-full invisible'
          }`}
          aria-label="Sections"
        >
          <div className="flex items-center justify-between px-4 pt-5 pb-3">
            <span className="text-[15px] font-semibold text-gray-900">Journal</span>
            <button type="button" onClick={close} className="p-2 -mr-2 rounded-md text-gray-500 hover:bg-gray-100" aria-label="Close menu">
              <CloseIcon className="w-5 h-5" />
            </button>
          </div>
          <div className="px-2 space-y-0.5">
            {SECTIONS.map(({ to, label, Icon, end }) => (
              <NavLink key={to} to={to} end={end} className={linkClass} onClick={close} tabIndex={isOpen ? 0 : -1}>
                <Icon className="w-5 h-5" />
                {label}
              </NavLink>
            ))}
          </div>
          <div className="mt-auto px-2 pb-5 border-t border-gray-100 pt-2">
            <NavLink to="/settings" className={linkClass} onClick={close} tabIndex={isOpen ? 0 : -1}>
              <GearIcon className="w-5 h-5" />
              Settings
            </NavLink>
          </div>
        </nav>
      </div>
    </NavContext.Provider>
  );
}

/** The small button that opens the section drawer. */
export function MenuButton({ className = '' }: { className?: string }) {
  const { open } = useContext(NavContext);
  return (
    <button
      type="button"
      onClick={open}
      className={`p-1.5 -ml-1.5 rounded-md text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors ${className}`}
      aria-label="Open menu"
    >
      <MenuIcon className="w-5 h-5" />
    </button>
  );
}
