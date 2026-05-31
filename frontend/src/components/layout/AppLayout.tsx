import { ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { BurgerMenu } from './BurgerMenu';

interface AppLayoutProps {
  children: ReactNode;
}

export function AppLayout({ children }: AppLayoutProps) {
  const location = useLocation();
  const isHomePage = location.pathname === '/';
  const isReflectionsPage = location.pathname.startsWith('/reflections');
  const isFullBleed = isHomePage || isReflectionsPage;

  return (
    <div className={`min-h-screen ${isFullBleed ? 'bg-white' : 'bg-gray-50'}`}>
      {/* Show burger menu on all authenticated pages */}
      <BurgerMenu />

      {/* For home page, no padding/constraints - content fills viewport */}
      {isFullBleed ? (
        <main className="h-screen w-full">
          {children}
        </main>
      ) : (
        <main className="max-w-7xl mx-auto py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      )}
    </div>
  );
}

