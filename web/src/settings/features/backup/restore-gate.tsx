import { useLocale } from '@ismou-workspace/translations/react';
import { PageState } from '@ismou-workspace/ui';
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useEffect, useState } from 'react';
import { useLocation } from 'react-router';
import { CORE_WEB_PATHS } from '../../../app.paths';
import { fetchLauncher } from '../../../shared/launcher/launcher.api';
import { withReturnTo } from '../../../shared/session/return-to';
import { useMessages } from '../../../translations';
import { CORE_ADMINISTRATION } from '../../api/admin.api';
import { fetchSettingsPage } from '../../api/settings.api';
import { settingsPageKey } from '../renderer/use-settings-page';

/** While Ismou restarts, it is asked for this often. */
export const RESTART_POLL_MS = 2_000;

/** Waits for Ismou to come back: a restore signed everyone out, so then it is the sign-in page. */
function Restarting() {
  const t = useMessages().admin.restart;
  const { pathname } = useLocation();
  const launcher = useQuery({
    queryKey: ['admin', 'restarting'],
    queryFn: ({ signal }) => fetchLauncher(signal),
    refetchInterval: RESTART_POLL_MS,
    retry: false,
    gcTime: 0,
  });
  const signedOut =
    launcher.error !== null && 'status' in launcher.error && launcher.error.status === 401;
  // Stopped answering, then back with the same session: nothing was restored.
  const [down, setDown] = useState(false);
  if (launcher.failureCount > 0 && !signedOut && !down) setDown(true);
  const back = down && launcher.isSuccess && launcher.failureCount === 0;
  useEffect(() => {
    if (signedOut) window.location.assign(withReturnTo(CORE_WEB_PATHS.signIn, pathname));
    else if (back) window.location.reload();
  }, [signedOut, back, pathname]);
  return <PageState state="loading" title={t.title} text={t.text} />;
}

/**
 * The Backup page, until a restore restarts Ismou: the page's own steps say a restore runs, then
 * either they say it restarts or the page stops answering.
 */
export function RestoreGate({ children }: { children: ReactNode }) {
  const locale = useLocale();
  // The renderer's own query: watched, never asked from here.
  const page = useQuery({
    queryKey: settingsPageKey(CORE_ADMINISTRATION, 'backup', undefined, locale),
    queryFn: ({ signal }) => fetchSettingsPage(CORE_ADMINISTRATION, 'backup', undefined, signal),
    enabled: false,
  });
  const steps = page.data?.blocks.find((block) => block.block === 'steps');
  const restarting =
    steps?.block === 'steps' &&
    (steps.steps.at(-1)?.state === 'running' || page.isError || page.failureCount > 0);
  const [gone, setGone] = useState(false);
  if (restarting && !gone) setGone(true);
  return gone ? <Restarting /> : children;
}
