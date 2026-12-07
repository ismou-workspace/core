import { useCallback } from 'react';
import { useSearchParams } from 'react-router';
import { CORE_WEB_PATHS } from '../../../app.paths';

/** The search param naming the app whose details are open (`?app=`). */
export const APP_DETAILS_PARAM = 'app';

/** The Applications page with the app's details open. */
export function appDetailsPath(appId: string): string {
  return `${CORE_WEB_PATHS.apps}?${new URLSearchParams({ [APP_DETAILS_PARAM]: appId })}`;
}

export interface AppDetails {
  /** The app whose details are open, if any. */
  appId: string | undefined;
  /** Opens an app's details (`undefined`: closes them). */
  show: (appId: string | undefined) => void;
}

/** Which app's details are open, kept in the address: the search across Admin opens them. */
export function useAppDetails(): AppDetails {
  const [params, setParams] = useSearchParams();
  const appId = params.get(APP_DETAILS_PARAM) ?? undefined;
  const show = useCallback(
    (next: string | undefined) =>
      setParams(
        (current) => {
          if (next) current.set(APP_DETAILS_PARAM, next);
          else current.delete(APP_DETAILS_PARAM);
          return current;
        },
        { replace: true },
      ),
    [setParams],
  );
  return { appId, show };
}
