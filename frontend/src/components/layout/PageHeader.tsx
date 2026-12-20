import type { ReactNode } from 'react';
import { MenuButton } from './NavDrawer';

interface PageHeaderProps {
  title: string;
  /** Right-hand actions. */
  children?: ReactNode;
}

/** Title row for every page except the day page: the menu button, the title, optional actions. */
export function PageHeader({ title, children }: PageHeaderProps) {
  return (
    <div className="flex items-center gap-2 mb-5">
      <MenuButton />
      <h1 className="text-xl font-semibold text-gray-900">{title}</h1>
      {children && <div className="ml-auto flex items-center gap-2">{children}</div>}
    </div>
  );
}
