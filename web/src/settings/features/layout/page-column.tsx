import { usePageTitle } from '@ismou-workspace/ui';
import type { ReactNode } from 'react';

/** The column of a page drawn by hand, as the renderer draws its own. */
export function PageColumn({ title, children }: { title: string; children: ReactNode }) {
  usePageTitle(title);
  return (
    <div className="mx-auto grid w-full max-w-170 grid-cols-1 gap-7">
      <h1 className="text-title">{title}</h1>
      {children}
    </div>
  );
}
