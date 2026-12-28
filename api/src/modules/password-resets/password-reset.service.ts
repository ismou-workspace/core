import { isAdminPermission } from '@ismou-workspace/contracts';
import {
  type AccountWithPermissions,
  CORE_PAGE_PATHS,
  type PasswordResetInfo,
} from '@ismou-workspace/core-contracts';
import { randomToken, sha256 } from '@ismou-workspace/server-kit';
import { HTTPException } from 'hono/http-exception';
import type { AccountService } from '../accounts/account.service';
import type { RecordActivity } from '../activity/activity-log.service';
import type { BrowserSessionService } from '../sessions/browser-session.service';
import type { DeviceService } from '../sessions/device.service';
import type { PasswordReset, PasswordResetRepository } from './password-reset.repository';

export const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000;

export interface PasswordResetServiceOptions {
  resets: PasswordResetRepository;
  accountService: Pick<
    AccountService,
    'findWithPermissions' | 'getWithPermissions' | 'hashPassword' | 'setPasswordHash'
  >;
  devices: Pick<DeviceService, 'endOthers'>;
  browserSessions: Pick<BrowserSessionService, 'start'>;
  /** Runs what it is given in one database transaction. */
  transaction: <Result>(run: () => Result) => Result;
  coreUrl: string;
  recordActivity: RecordActivity;
}

/**
 * Links an administrator gives for an account to choose a new password: a random token kept
 * hashed, used once, valid for an hour, one per account.
 */
export function createPasswordResetService({
  resets,
  accountService,
  devices,
  browserSessions,
  transaction,
  coreUrl,
  recordActivity,
}: PasswordResetServiceOptions) {
  /**
   * Whether a reset by `administrator` gives them nothing they lack: every administration
   * permission of the target is theirs too.
   */
  function mayReset(administrator: AccountWithPermissions, target: AccountWithPermissions) {
    return target.permissions
      .filter(isAdminPermission)
      .every((permission) => administrator.permissions.includes(permission));
  }

  /** The reset of a token while it works: not used, replaced, expired, nor gone too far. */
  function usable(token: string): { reset: PasswordReset; target: AccountWithPermissions } {
    const reset = resets.find(sha256(token), new Date());
    const target = reset && accountService.findWithPermissions(reset.accountId);
    const creator = reset?.createdBy
      ? accountService.findWithPermissions(reset.createdBy)
      : undefined;
    // Checked again: the target may have been given permissions since.
    if (!reset || !target || !creator || !mayReset(creator, target)) {
      throw new HTTPException(404, { message: 'This link no longer works.' });
    }
    return { reset, target };
  }

  return {
    /** A new link for the account, shown this once. */
    create(accountId: string, createdBy: string): { url: string; expiresAt: string } {
      if (accountId === createdBy) {
        throw new HTTPException(403, { message: 'Change your own password instead.' });
      }
      const target = accountService.getWithPermissions(accountId);
      if (!mayReset(accountService.getWithPermissions(createdBy), target)) {
        throw new HTTPException(403, {
          message: 'This account administers more than you do: you cannot reset its password.',
        });
      }
      const token = randomToken();
      const createdAt = new Date();
      const expiresAt = new Date(createdAt.getTime() + PASSWORD_RESET_TTL_MS);
      resets.replace({ tokenHash: sha256(token), accountId, createdBy, createdAt, expiresAt });
      recordActivity({
        action: 'admin:password-reset-created',
        accountId: createdBy,
        details: { targetAccountId: accountId },
      });
      // In the fragment, which reaches no server log.
      const url = new URL(CORE_PAGE_PATHS.passwordReset, coreUrl);
      url.hash = token;
      return { url: url.href, expiresAt: expiresAt.toISOString() };
    },

    lookup(token: string): PasswordResetInfo {
      const { reset, target } = usable(token);
      return { email: target.account.email, expiresAt: reset.expiresAt.toISOString() };
    },

    /**
     * Sets the password, signs every device out, uses the link up and signs the browser asking
     * in; returns the account and its new session token.
     */
    async complete(token: string, password: string, userAgent: string) {
      // Refused before the cost of hashing.
      usable(token);
      const passwordHash = await accountService.hashPassword(password);
      // No await below: the link is checked again and used up atomically.
      const completed = transaction(() => {
        const { reset, target } = usable(token);
        const { id } = target.account;
        resets.delete(reset.tokenHash);
        accountService.setPasswordHash(id, passwordHash);
        devices.endOthers(id);
        return { current: target, sessionToken: browserSessions.start(id, userAgent) };
      });
      recordActivity({ action: 'account:password-reset', accountId: completed.current.account.id });
      return completed;
    },
  };
}

export type PasswordResetService = ReturnType<typeof createPasswordResetService>;
