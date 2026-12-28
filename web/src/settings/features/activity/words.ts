import type { ActivityEvent } from '@ismou-workspace/core-contracts';
import { useTranslator } from '@ismou-workspace/web-kit';
import { useMessages } from '../../../translations';

/** Who, where and what of an event, as people read them. */
export function useEventWords() {
  const t = useMessages().activity;
  const translator = useTranslator();
  const who = ({ account, accountId, via }: ActivityEvent) => {
    const name = account?.name ?? (accountId ? t.deletedAccount : t.noAccount);
    return via ? t.through(name, via.name) : name;
  };
  const where = ({ app, appId }: ActivityEvent) =>
    app?.name ?? (appId && appId !== 'core' ? t.removedApp : t.core);
  return { who, where, action: (action: string) => translator.activityActionLabel(action) };
}
