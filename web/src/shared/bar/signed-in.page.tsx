import { PageState } from '@ismou-workspace/ui';
import { useEffect } from 'react';
import { useMessages } from '../../translations';

/** Where the sign-in window ends up: it closes itself, and the bar reads the session. */
export function SignedInPage() {
  const t = useMessages().bar;
  useEffect(() => window.close(), []);
  return <PageState state="gone" title={t.signedIn} text="" />;
}
