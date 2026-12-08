import { SECURITY_EVENTS } from '@ismou-workspace/contracts';
import type { Logger } from '@ismou-workspace/server-kit';
import type { AppRepository } from './app.repository';
import type { SecurityEventService } from './security-event.service';

export interface AccountUpdateNotifierOptions {
  apps: Pick<AppRepository, 'list'>;
  securityEvents: Pick<SecurityEventService, 'deliver'>;
  logger: Logger;
}

/**
 * Tells every enrolled app that an account changed (its name, email, avatar or language): each
 * renews its sessions' grants of that account, whose new ID tokens carry it as it is now. An app
 * that isn't told (down) takes it at its sessions' next refresh: nothing is kept to retry.
 */
export function createAccountUpdateNotifier({
  apps,
  securityEvents,
  logger,
}: AccountUpdateNotifierOptions) {
  return {
    /** Never throws nor waits: the events are delivered in the background. */
    notify(accountId: string): void {
      for (const { app } of apps.list()) {
        securityEvents
          .deliver(app, SECURITY_EVENTS.accountUpdated, accountId)
          .catch((error: unknown) =>
            logger.warn(
              { err: error, appId: app.id, accountId },
              'An app could not be told about an updated account',
            ),
          );
      }
    },
  };
}
