import type {
  SettingsAction,
  SettingsField,
  SettingsItemRef,
  SettingsLink,
  SettingsOption,
  SettingsValue,
} from '@ismou-workspace/contracts';
import { createContext, useContext } from 'react';
import type { SettingsTarget } from '../../api/settings.api';
import type { FormValues } from './values';

/** What the blocks of one page share. */
export interface Renderer {
  target: SettingsTarget;
  page: string;
  of: string | undefined;
  /** The app's name; `undefined` for Ismou's own pages. */
  appName: string | undefined;
  offline: boolean;
  /** The item whose own page this is: its fields and actions name it. */
  item: SettingsItemRef | undefined;
  /** The fields' values as they stand, by id: what `when` reads. */
  values: FormValues;
  /** By field key: what is typed or picked and not yet answered. */
  overrides: Readonly<Record<string, SettingsValue>>;
  /** By field key: why the app refused it. */
  errors: Readonly<Record<string, string>>;
  /** The action running without a dialog. */
  running: string | undefined;
  change: (field: SettingsField, value: SettingsValue, item?: SettingsItemRef) => void;
  act: (action: SettingsAction, item?: SettingsItemRef) => void;
  follow: (link: SettingsLink) => void;
  search: (field: string, query: string, form?: string) => Promise<SettingsOption[]>;
  /** Reads an item of a list on a page of its own. */
  openItem: (item: SettingsItemRef) => void;
  reorder: (list: string, items: string[]) => void;
}

export const RendererContext = createContext<Renderer | null>(null);

export function useRenderer(): Renderer {
  const renderer = useContext(RendererContext);
  if (!renderer) throw new Error('A settings block outside its page.');
  return renderer;
}
