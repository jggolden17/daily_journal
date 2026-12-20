import { ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { NavProvider } from './NavDrawer';

interface AppLayoutProps {
  children: ReactNode;
}

export function AppLayout({ children }: AppLayoutProps) {
  const location = useLocation();
  // Day pages manage their own full-height scroll container.
  const isDayPage = location.pathname === '/' || location.pathname.startsWith('/day/');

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
