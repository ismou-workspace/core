import { SECURITY_EVENTS } from '@ismou-workspace/contracts';
import type { Logger } from '@ismou-workspace/server-kit';
import type {
  AccountDeletionNotice,
  AccountDeletionNoticeRepository,
} from './account-deletion-notice.repository';
import type { AppRepository } from './app.repository';
import type { SecurityEventService } from './security-event.service';

/** How often due notices are looked for, once scheduled. */
const RETRY_INTERVAL_MS = 5 * 60 * 1000;
/** The first retry waits this long; each failure doubles it, up to the maximum. */
const FIRST_RETRY_DELAY_MS = 60 * 1000;
const MAX_RETRY_DELAY_MS = 6 * 60 * 60 * 1000;
/** After this many failures (about a week), the notice is dropped and the failure logged. */
const MAX_ATTEMPTS = 40;

export interface AccountDeletionNotifierOptions {
  apps: Pick<AppRepository, 'list' | 'find'>;
  notices: AccountDeletionNoticeRepository;
  securityEvents: Pick<SecurityEventService, 'deliver'>;
  /**
   * What the core keeps itself under an app's id (Artemis): told like an app, and again until it
   * succeeds.
   */
  builtIn?: Readonly<Record<string, (accountId: string) => Promise<void>>>;
  /** Where an app that could not be told is logged. */
  logger: Logger;
}

/**
 * Tells every enrolled app that an account is gone, so each drops what belonged to it (its
 * files, its shares, its sessions). Each notice is stored first and deleted once the app
 * acknowledged it: an app that is down or refuses is told again later, with a growing delay,
 * until it does (or is revoked).
 */
export function createAccountDeletionNotifier({
  apps,
  notices,
  securityEvents,
  builtIn = {},
  logger,
}: AccountDeletionNotifierOptions) {
  /** Notices being delivered: a retry never delivers one twice at the same time. */
  const inFlight = new Set<string>();

  /** Delivers one notice, keeping it for later when the app doesn't acknowledge it. Never throws. */
  async function deliver(notice: AccountDeletionNotice): Promise<void> {
    if (inFlight.has(notice.id)) return;
    inFlight.add(notice.id);
    try {
      await attempt(notice);
    } catch (error) {
      // The store itself failed (e.g. closed at shutdown): the notice stays due.
      logger.error(
        { err: error, appId: notice.appId },
        'Could not process an account deletion notice',
      );
    } finally {
      inFlight.delete(notice.id);
    }
  }

  async function attempt(notice: AccountDeletionNotice): Promise<void> {
    const own = builtIn[notice.appId];
    const registered = own ? undefined : apps.find(notice.appId);
    if (!own && !registered) {
      notices.delete(notice.id);
      return;
    }
    try {
      if (own) await own(notice.accountId);
      else if (registered) {
        await securityEvents.deliver(
          registered.app,
          SECURITY_EVENTS.accountDeleted,
          notice.accountId,
        );
      }
      notices.delete(notice.id);
    } catch (error) {
      const attempts = notice.attempts + 1;
      if (attempts >= MAX_ATTEMPTS) {
        notices.delete(notice.id);
        logger.error(
          { err: error, appId: notice.appId, accountId: notice.accountId, attempts },
          'An app never acknowledged a deleted account: given up',
        );
        return;
      }
      const delay = Math.min(FIRST_RETRY_DELAY_MS * 2 ** (attempts - 1), MAX_RETRY_DELAY_MS);
      notices.postpone(notice.id, attempts, new Date(Date.now() + delay));
      logger.warn(
        { err: error, appId: notice.appId, accountId: notice.accountId, attempts },
        'An app could not be told about a deleted account: it will be told again',
      );
    }
  }

  /** Delivers every notice due now. Never throws. */
  async function retryDue(): Promise<void> {
    try {
      await Promise.all(notices.listDue(new Date()).map(deliver));
    } catch (error) {
      logger.error({ err: error }, 'Could not read the account deletion notices');
    }
  }

  return {
    /** Never throws nor waits: the notices are stored, then delivered in the background. */
    notify(accountId: string): void {
      try {
        const created = notices.create(accountId, [
          ...Object.keys(builtIn),
          ...apps.list().map(({ app }) => app.id),
        ]);
        for (const notice of created) void deliver(notice);
      } catch (error) {
        // The account is already gone: its deletion must still succeed.
        logger.error({ err: error, accountId }, 'Could not store the account deletion notices');
      }
    },

    retryDue,

    /** Retries now, then regularly, without keeping the process alive. Returns the stop function. */
    scheduleRetries(): () => void {
      void retryDue();
      const timer = setInterval(() => void retryDue(), RETRY_INTERVAL_MS);
      timer.unref();
      return () => clearInterval(timer);
    },
  };
}

export type AccountDeletionNotifier = ReturnType<typeof createAccountDeletionNotifier>;
