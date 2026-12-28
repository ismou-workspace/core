import { barMessage } from '@ismou-workspace/contracts';
import { CORE_PAGE_PATHS } from '@ismou-workspace/core-contracts';
import { BarZone, Notice, PageState } from '@ismou-workspace/ui';
import { navigateToUrl } from '@ismou-workspace/web-kit';
import { useEffect, useState } from 'react';
import { Outlet } from 'react-router';
import { useMessages } from '../../translations';
import { openSignIn } from '../session/open-sign-in';
import { withReturnTo } from '../session/return-to';
import { SignedInSession } from '../session/session-gate';
import { useCurrentSession } from '../session/use-current-session';
import { isFramed } from './use-bar-bridge';

/** While the sign-in window may be open, the session is read this often. */
export const SIGN_IN_POLL_MS = 1500;

/**
 * Signed out, the framed bar can't send the browser anywhere: sign-in refuses frames. It opens it
 * in a window, and reads the session until signed in.
 */
function SignedOut({ onCheck }: { onCheck: () => void }) {
  const t = useMessages().bar;
  const [asked, setAsked] = useState(false);

  // The host opens its frame on `ready`, and closes it on `close`: neither says anything.
  useEffect(() => {
    if (!isFramed()) return;
    window.parent.postMessage(barMessage({ type: 'ready' }), '*');
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') window.parent.postMessage(barMessage({ type: 'close' }), '*');
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

  useEffect(() => {
    window.addEventListener('focus', onCheck);
    const timer = asked ? setInterval(onCheck, SIGN_IN_POLL_MS) : undefined;
    return () => {
      window.removeEventListener('focus', onCheck);
      clearInterval(timer);
    };
  }, [asked, onCheck]);

  const signIn = () => {
    const framed = isFramed();
    const back = framed ? CORE_PAGE_PATHS.barSignedIn : CORE_PAGE_PATHS.bar;
    const url = new URL(withReturnTo(CORE_PAGE_PATHS.signIn, back), window.location.origin).href;
    if (!framed) return navigateToUrl(url);
    openSignIn(url);
    setAsked(true);
  };

  return (
    <BarZone>
      <Notice title={t.signedOut} action={{ label: t.signIn, onAct: signIn }} />
    </BarZone>
  );
}

/** Renders the bar for a signed-in account, offers to sign in to anyone else. */
export function BarGate() {
  const session = useCurrentSession();
  const { refetch } = session;
  const [check] = useState(() => () => void refetch());

  if (session.isPending) return null;
  if (session.isError) {
    return <PageState state="broken" action={{ onAct: check }} />;
  }
  const { current, preferences } = session.data;
  if (!current || !preferences) return <SignedOut onCheck={check} />;
  return (
    <SignedInSession current={current} preferences={preferences} live={false}>
      <Outlet />
    </SignedInSession>
  );
}
