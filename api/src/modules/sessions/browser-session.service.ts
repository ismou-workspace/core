import { randomToken, sha256 } from '@ismou-workspace/server-kit';
import type { RecordActivity } from '../activity/activity-log.service';
import type { BrowserSessionRepository } from './browser-session.repository';

export const BROWSER_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** How long a browser signed out from the list of devices can be brought back. */
export const SESSION_UNDO_MS = 60_000;
/** A session's last use is written at most this often. */
const LAST_SEEN_PRECISION_MS = 60 * 60 * 1000;
/** A user agent is only read for its browser and system: no more of it is kept. */
const USER_AGENT_LENGTH = 512;

export interface BrowserSessionServiceOptions {
  sessions: BrowserSessionRepository;
  /** Writes to the activity log (never throws). */
  recordActivity: RecordActivity;
}

/**
 * Sign-in state of a browser on the core. It is the single sign-on session:
 * OIDC interactions complete silently while it is valid. Tokens are opaque and stored hashed.
 */
export function createBrowserSessionService({
  sessions,
  recordActivity,
}: BrowserSessionServiceOptions) {
  function findAccountId(token: string): string | undefined {
    const now = new Date();
    const session = sessions.findByToken(sha256(token), now);
    if (!session) return undefined;
    if (now.getTime() - session.lastSeenAt.getTime() >= LAST_SEEN_PRECISION_MS) {
      sessions.touch(session.id, now);
    }
    return session.accountId;
  }

  return {
    /** Opens a session and returns its token, to hand to the browser. */
    start(accountId: string, userAgent: string): string {
      const token = randomToken();
      const now = Date.now();
      sessions.purge(new Date(now), new Date(now - SESSION_UNDO_MS));
      sessions.create({
        tokenHash: sha256(token),
        accountId,
        userAgent: userAgent.slice(0, USER_AGENT_LENGTH),
        createdAt: new Date(now),
        lastSeenAt: new Date(now),
        expiresAt: new Date(now + BROWSER_SESSION_TTL_MS),
      });
      return token;
    },

    findAccountId,

    /** The id of the token's session, as the list of devices names it. */
    findId(token: string): string | undefined {
      return sessions.findByToken(sha256(token), new Date())?.id;
    },

    /** Remembers which single sign-on session the browser's apps signed in with. */
    linkOidcSession(token: string, accountId: string, oidcSessionUid: string) {
      sessions.linkOidcSession(sha256(token), accountId, oidcSessionUid);
    },

    /** Forgets the browser's own session (single logout from an app ends the rest itself). */
    revoke(token: string) {
      const accountId = findAccountId(token);
      sessions.delete(sha256(token));
      if (accountId) recordActivity({ action: 'account:signed-out', accountId });
    },
  };
}

export type BrowserSessionService = ReturnType<typeof createBrowserSessionService>;
