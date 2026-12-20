import { ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { NavProvider } from './NavDrawer';

interface AppLayoutProps {
  children: ReactNode;
}

export function AppLayout({ children }: AppLayoutProps) {
  const location = useLocation();
  // Day pages, and the reflections between them, manage their own full-height scroll container.
  const isDayPage = location.pathname === '/' || /^\/(day|week|month)\//.test(location.pathname);

  return (
    <NavProvider>
      <div className="min-h-screen bg-white">
        {isDayPage ? (
          <main className="h-screen w-full">{children}</main>
        ) : (
          <main className="w-full">{children}</main>
        )}
      </div>
    </NavProvider>
  );
}
