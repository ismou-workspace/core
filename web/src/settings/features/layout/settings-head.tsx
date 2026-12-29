import type { AppPageProps } from '@ismou-workspace/ui';
import {
  createContext,
  type MutableRefObject,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

/** The places of Settings: the words at the top of its pages, and a page's trail. */
export type SettingsPlaceId = 'account' | 'apps' | 'sources' | 'admin';

/** What a page of Settings says about itself while it is shown. */
export interface SettingsHeadInput {
  /** The thing's name, in the head's title. */
  title: string;
  /** The place it is in: the trail above the title, and where the trail goes. */
  trail: SettingsPlaceId;
  /** The app's tint, the page's light; neutral by default. */
  tint?: AppPageProps['tint'];
  /** The back button. Without one, the layout goes to the page above. */
  back?: () => void;
}

/** The head as the layout holds it: the page's words, while the page is shown. */
export interface SettingsHead {
  title: string;
  trail: SettingsPlaceId;
  tint: NonNullable<AppPageProps['tint']>;
}

export interface SettingsHeadStore {
  set: (head: SettingsHead | null) => void;
  back: MutableRefObject<(() => void) | undefined>;
}

/** Given by the layout to the pages it frames. Outside it, a page's head is nothing. */
export const SettingsHeadContext = createContext<SettingsHeadStore | null>(null);

/** The layout's store: the head, and the back button of the page shown. */
export function useSettingsHeadStore(): { head: SettingsHead | null; store: SettingsHeadStore } {
  const [head, set] = useState<SettingsHead | null>(null);
  const back = useRef<(() => void) | undefined>(undefined);
  const store = useMemo(() => ({ set, back }), []);
  return { head, store };
}

/**
 * A page of Settings sets its head: its name, its trail, its tint. The layout draws the head in
 * place of the places, so a thing one has gone into reads as a thing. `null` is the page of a place
 * (Account, Apps, Sources, Admin), which keeps the places at the top. Only the primitives set the
 * head, so a `back` that changes on each render costs nothing.
 */
export function useSettingsHead(input: SettingsHeadInput | null): void {
  const store = useContext(SettingsHeadContext);
  const title = input?.title;
  const trail = input?.trail;
  const tint = input?.tint ?? 'none';
  const back = input?.back;
  const set = store?.set;
  const backRef = store?.back;

  useLayoutEffect(() => {
    if (!set || title === undefined || trail === undefined) return;
    set({ title, trail, tint });
    return () => set(null);
  }, [set, title, trail, tint]);

  useLayoutEffect(() => {
    if (backRef) backRef.current = back;
  });
}
