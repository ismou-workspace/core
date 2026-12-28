import type { SettingsAppList, StatusTone } from '@ismou-workspace/contracts';
import { SettingsCard } from '@ismou-workspace/ui';
import type { MouseEvent } from 'react';
import { useNavigate } from 'react-router';
import { useMessages } from '../../../translations';
import { settingsPath } from '../renderer/settings-path';

type SettingsApp = SettingsAppList['apps'][number];

/** A card's badge knows fewer tones than a status. */
const badgeTone = (tone: StatusTone) =>
  tone === 'success' || tone === 'danger' ? tone : 'warning';

/** An app's way into its settings, with how it stands. */
export function AppCard({ app }: { app: SettingsApp }) {
  const t = useMessages().account;
  const navigate = useNavigate();
  const scope = app.scopes.account;
  const href = settingsPath({ appId: app.id, scope: 'account' }, 'main');
  const overview = scope?.state === 'ready' ? scope.overview : undefined;
  const state = overview
    ? overview.summary
    : scope?.state === 'unreachable'
      ? t.notResponding
      : t.openOnce;
  const attention = overview?.attention;
  return (
    <SettingsCard
      name={app.name}
      state={state}
      tint={app.tint ?? 'pink'}
      src={app.iconUrl}
      {...(attention && { badge: { label: attention.label, tone: badgeTone(attention.tone) } })}
      href={href}
      onOpen={(event?: MouseEvent) => {
        if (event?.ctrlKey || event?.metaKey || event?.shiftKey) return;
        event?.preventDefault();
        void navigate(href);
      }}
    />
  );
}
