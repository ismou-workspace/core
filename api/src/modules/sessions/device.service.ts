import { type Logger, sha256 } from '@ismou-workspace/server-kit';
import type Provider from 'oidc-provider';
import type { RecordActivity } from '../activity/activity-log.service';
import type { NativeSessionService } from '../native-clients/native-session.service';
import type { OidcRecordRepository } from '../oidc/oidc-record.repository';
import type { BrowserSessionRepository } from './browser-session.repository';
import { type BrowserSessionService, SESSION_UNDO_MS } from './browser-session.service';
import { type DeviceName, deviceNameOf } from './device-name';
import type { NativeDeviceRepository } from './native-device.repository';

/** A browser signed in to the core, or a device signed in with a native client. */
export type Device = {
  id: string;
  createdAt: Date;
  lastSeenAt: Date;
} & (
  | ({ kind: 'browser'; current: boolean } & DeviceName)
  | { kind: 'native'; clientId: string; name: string }
);

/** What `oidc-provider` keeps of a single sign-on session, as far as signing it out goes. */
interface OidcSessionRecord {
  jti: string;
  uid: string;
  authorizations?: Record<string, { sid?: string; grantId?: string; persistsLogout?: boolean }>;
}

/** What `oidc-provider`'s clients do and its types omit: send a logout token (`sub`, `sid`). */
interface BackChannelLogoutClient {
  backchannelLogoutUri?: string;
  backchannelLogout(sub: string, sid: string): Promise<void>;
}

export interface DeviceServiceOptions {
  provider: Provider;
  sessions: BrowserSessionRepository;
  browserSessions: Pick<BrowserSessionService, 'findId' | 'revoke'>;
  nativeDevices: NativeDeviceRepository;
  nativeSessions: Pick<NativeSessionService, 'revoked'>;
  records: Pick<
    OidcRecordRepository,
    'find' | 'findByUid' | 'listByAccount' | 'delete' | 'deleteGrant'
  >;
  /** Writes to the activity log (never throws). */
  recordActivity: RecordActivity;
  logger: Logger;
}

/**
 * Where an account is signed in: browsers on the core and, through them, its apps; and native
 * clients. Signing one out ends what it opened.
 */
export function createDeviceService({
  provider,
  sessions,
  browserSessions,
  nativeDevices,
  nativeSessions,
  records,
  recordActivity,
  logger,
}: DeviceServiceOptions) {
  async function tell(clientId: string, accountId: string, sid: string) {
    const client = (await provider.Client.find(clientId)) as BackChannelLogoutClient | undefined;
    if (client?.backchannelLogoutUri) await client.backchannelLogout(accountId, sid);
  }

  /**
   * Ends a browser's single sign-on session: each app it signed in to hears of it and loses its
   * grant. A grant kept past the session (`offline_access`) is a native client's: a device of its
   * own, which stays.
   */
  function endApps(accountId: string, session: OidcSessionRecord) {
    for (const [clientId, { sid, grantId, persistsLogout }] of Object.entries(
      session.authorizations ?? {},
    )) {
      if (persistsLogout) continue;
      if (grantId) records.deleteGrant(grantId);
      if (!sid) continue;
      tell(clientId, accountId, sid).catch((error: unknown) => {
        // The app finds out at its next refresh (`invalid_grant`).
        logger.warn({ err: error, appId: clientId }, 'An app could not be told a session ended');
      });
    }
    records.delete('Session', session.jti);
  }

  function endAppsOf(accountId: string, oidcSessionUid: string | null) {
    if (!oidcSessionUid) return;
    const session = records.findByUid('Session', oidcSessionUid) as OidcSessionRecord | undefined;
    if (session) endApps(accountId, session);
  }

  function endNative(grantId: string) {
    nativeSessions.revoked(grantId);
    records.deleteGrant(grantId);
    nativeDevices.delete(grantId);
  }

  /** The devices whose grant still stands: one revoked or expired took its device with it. */
  function liveNativeDevices(accountId: string) {
    return nativeDevices.listByAccount(accountId).filter(({ grantId }) => {
      if (records.find('Grant', grantId)) return true;
      nativeDevices.delete(grantId);
      return false;
    });
  }

  /** Every device of the account but the browser of `keptToken` (all, without one). */
  function endOthers(accountId: string, keptToken?: string) {
    const kept = keptToken ? sessions.findByToken(sha256(keptToken), new Date()) : undefined;
    // Every single sign-on session, not only those a listed browser is linked to.
    for (const record of records.listByAccount('Session', accountId) as OidcSessionRecord[]) {
      if (record.uid !== kept?.oidcSessionUid) endApps(accountId, record);
    }
    sessions.deleteOthersOfAccount(accountId, kept?.id);
    for (const { grantId } of liveNativeDevices(accountId)) endNative(grantId);
  }

  return {
    /** The account's devices, the last used first. */
    list(accountId: string, currentToken?: string): Device[] {
      const current = currentToken ? browserSessions.findId(currentToken) : undefined;
      const browsers = sessions.listByAccount(accountId, new Date()).map(
        ({ id, userAgent, createdAt, lastSeenAt }): Device => ({
          kind: 'browser',
          id,
          ...deviceNameOf(userAgent),
          current: id === current,
          createdAt,
          lastSeenAt,
        }),
      );
      const natives = liveNativeDevices(accountId).map(
        ({ grantId, clientId, name, createdAt, lastSeenAt }): Device => ({
          kind: 'native',
          id: grantId,
          clientId,
          name,
          createdAt,
          lastSeenAt,
        }),
      );
      return [...browsers, ...natives].sort(
        (first, second) => second.lastSeenAt.getTime() - first.lastSeenAt.getTime(),
      );
    },

    /**
     * Signs one device out, and says which kind it was (`undefined`: no such device). A browser
     * can be brought back for a moment (`undoSignOut`); a native client's grant can't.
     */
    signOut(accountId: string, id: string): Device['kind'] | undefined {
      const now = new Date();
      const session = sessions.find(accountId, id, now);
      if (session) {
        endAppsOf(accountId, session.oidcSessionUid);
        sessions.revoke(id, now);
      } else if (nativeDevices.find(accountId, id)) {
        endNative(id);
      } else {
        return undefined;
      }
      recordActivity({ action: 'account:signed-out', accountId });
      return session ? 'browser' : 'native';
    },

    /** Brings back a browser just signed out: its apps then sign in again through the core. */
    undoSignOut(accountId: string, id: string): boolean {
      return sessions.restore(accountId, id, new Date(Date.now() - SESSION_UNDO_MS));
    },

    /** The browser asking signs out, and of its apps. */
    signOutCurrent(token: string) {
      const session = sessions.findByToken(sha256(token), new Date());
      if (session) endAppsOf(session.accountId, session.oidcSessionUid);
      browserSessions.revoke(token);
    },

    endOthers,

    /** "Sign out all other devices". */
    signOutOthers(accountId: string, keptToken: string) {
      endOthers(accountId, keptToken);
      recordActivity({ action: 'account:devices-signed-out', accountId });
    },

    /** A native client refreshed its tokens. */
    seen(grantId: string) {
      nativeDevices.touch(grantId, new Date());
    },
  };
}

export type DeviceService = ReturnType<typeof createDeviceService>;
