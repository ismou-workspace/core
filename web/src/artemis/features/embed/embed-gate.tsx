import { RetryMessage } from '@ismou-workspace/ui';
import { type ReactNode, useEffect, useState } from 'react';
import { CORE_WEB_PATHS } from '../../../app.paths';
import { withReturnTo } from '../../../shared/session/return-to';
import { useCurrentSession } from '../../../shared/session/use-current-session';
import { ARTEMIS_WEB_PATHS } from '../../app.paths';
import { ArtemisSession } from '../../artemis-session';
import { EmbedSignedOut } from './embed-signed-out';

/** The window sign-in opens in: one at a time. */
const SIGN_IN_POPUP_NAME = 'ismou-sign-in';
const SIGN_IN_POPUP_FEATURES = 'popup,width=480,height=720';

/** While its sign-in popup may be open, the embed reads the session this often… */
export const SIGN_IN_POLL_MS = 1500;
/** …for this long at most. */
const SIGN_IN_POLL_LIMIT_MS = 10 * 60_000;

/**
 * The embed's session. Framed by another app, it can't send the browser to sign in (the core's
 * sign-in pages refuse to be framed): signed out, it shows one line whose button signs in by
 * popup, and reads the session again as the window regains focus, and while the popup may be open.
 */
export function EmbedGate({ children }: { children: ReactNode }) {
  const session = useCurrentSession();
  const signedOut = session.data !== undefined && !session.data.current;
  const { refetch } = session;
  const [popupOpenedAt, setPopupOpenedAt] = useState<number | null>(null);

  useEffect(() => {
    if (!signedOut) return;
    const check = () => void refetch();
    window.addEventListener('focus', check);
    return () => window.removeEventListener('focus', check);
  }, [signedOut, refetch]);

  useEffect(() => {
    if (popupOpenedAt === null || !signedOut) return;
    const timer = setInterval(() => {
      if (Date.now() - popupOpenedAt > SIGN_IN_POLL_LIMIT_MS) setPopupOpenedAt(null);
      else void refetch();
    }, SIGN_IN_POLL_MS);
    return () => clearInterval(timer);
  }, [popupOpenedAt, signedOut, refetch]);

  if (session.isError) {
    return (
      <RetryMessage serviceName="Ismou" error={session.error} onRetry={() => session.refetch()} />
    );
  }
  if (!session.data) return null;
  if (!session.data.current) {
    const connect = () => {
      window.open(
        withReturnTo(CORE_WEB_PATHS.signIn, ARTEMIS_WEB_PATHS.embedSignedIn),
        SIGN_IN_POPUP_NAME,
        SIGN_IN_POPUP_FEATURES,
      );
      setPopupOpenedAt(Date.now());
    };
    return <EmbedSignedOut connect={connect} />;
  }
  return (
    <ArtemisSession current={session.data.current} preferences={session.data.preferences}>
      {children}
    </ArtemisSession>
  );
}
