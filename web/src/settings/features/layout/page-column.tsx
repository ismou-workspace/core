import { SettingColumns, usePageTitle } from '@ismou-workspace/ui';
import type { ReactNode } from 'react';
import { type SettingsPlaceId, useSettingsHead } from './settings-head';

/**
 * The column of a page drawn by hand, as the renderer draws its own: its head is the layout's, its
 * groups are columns. Pass the groups as separate children to have them side by side.
 */
export function PageColumn({
  title,
  trail,
  children,
}: {
  title: string;
  trail: SettingsPlaceId;
  children: ReactNode;
}) {
  usePageTitle(title);
  useSettingsHead({ title, trail });
  return (
    <>
      <h1 className="sr-only">{title}</h1>
      <SettingColumns>{children}</SettingColumns>
    </>
  );
}
