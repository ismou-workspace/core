import type { ActivityLevel } from '@ismou-workspace/contracts';
import type { ActivityEvent } from '@ismou-workspace/core-contracts';
import {
  AppLogo,
  Badge,
  type BadgeProps,
  CoreAppIcon,
  EntityAvatar,
  Identity,
  PlaceholderAvatar,
} from '@ismou-workspace/ui';
import { ProhibitIcon } from '@phosphor-icons/react';
import { accountAvatarProps } from '../../../shared/avatar/account-avatar';
import { useMessages } from '../../../translations';

/** Inline with the row's text. */
const MARK_SIZE = 20;

const LEVEL_VARIANTS: Record<ActivityLevel, BadgeProps['variant']> = {
  info: 'subtle',
  warn: 'warning',
  error: 'danger',
};

/** Quiet for information, coloured only when something needs a look. */
export function ActivityLevelBadge({ level }: { level: ActivityLevel }) {
  const t = useMessages().admin.logs.levels;
  return <Badge variant={LEVEL_VARIANTS[level]}>{t[level]}</Badge>;
}

interface IdentityProps {
  event: ActivityEvent;
  className?: string;
}

interface AccountIdentityProps extends IdentityProps {
  /** The account's email under its name, e.g. in the event's detail. */
  withEmail?: boolean;
}

/** Who acted: the account's avatar and name, or what is left of it. */
export function ActivityAccount({ event, className, withEmail = false }: AccountIdentityProps) {
  const t = useMessages().admin.logs;
  const { account, accountId } = event;
  if (account) {
    return (
      <Identity
        size="sm"
        className={className}
        media={<EntityAvatar {...accountAvatarProps(account)} size={MARK_SIZE} />}
        title={<span title={account.email}>{account.name}</span>}
        description={withEmail ? account.email : undefined}
      />
    );
  }
  return (
    <Identity
      size="sm"
      className={className}
      media={<PlaceholderAvatar size={MARK_SIZE} icon={<ProhibitIcon />} />}
      title={
        <span className="text-muted-foreground italic">
          {accountId ? t.deletedAccount : t.noAccount}
        </span>
      }
    />
  );
}

/** Where it happened: the app's icon and name, the core, or a revoked app. */
export function ActivityAppMark({ event, className }: IdentityProps) {
  const t = useMessages().admin.logs;
  const { app, appId } = event;
  if (!appId) {
    return (
      <Identity
        size="sm"
        className={className}
        media={<CoreAppIcon size="xs" />}
        title={t.coreApp}
      />
    );
  }
  if (app) {
    return (
      <Identity
        size="sm"
        className={className}
        media={<AppLogo src={app.iconUrl} name={app.name} size="xs" />}
        title={app.name}
      />
    );
  }
  return (
    <Identity
      size="sm"
      className={className}
      media={<PlaceholderAvatar size={MARK_SIZE} shape="square" />}
      title={<span className="text-muted-foreground italic">{t.deletedApp}</span>}
    />
  );
}
