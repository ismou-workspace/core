import { useCurrentAccount } from '../shared/session/use-current-account';
import { useCurrentSession } from '../shared/session/use-current-session';
import { ArtemisSession } from './artemis-session';
import { ArtemisLayout } from './features/layout/artemis-layout';

/** Artemis, the core's home: its frame, under the core's session. */
export function ArtemisRoot() {
  const current = useCurrentAccount();
  const session = useCurrentSession();
  return (
    <ArtemisSession current={current} preferences={session.data?.preferences}>
      <ArtemisLayout />
    </ArtemisSession>
  );
}
