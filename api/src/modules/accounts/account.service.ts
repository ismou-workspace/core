import { randomUUID } from 'node:crypto';
import {
  type Account,
  type AccountPreferences,
  ADMIN_PERMISSIONS,
  type AdminPermission,
  type AvatarReference,
  DIRECTORY_SEARCH_LIMIT,
  isAdminPermission,
  isBaseAccountPermission,
  type Permission,
} from '@ismou-workspace/contracts';
import type {
  AccountPreferencesUpdate,
  AccountUpdate,
  AccountWithPermissions,
  PasswordChange,
  RegistrationInput,
  SignInInput,
} from '@ismou-workspace/core-contracts';
import { hash as argonHash, type Options, verify } from '@node-rs/argon2';
import { HTTPException } from 'hono/http-exception';
import type { RecordActivity } from '../activity/activity-log.service';
import type { Admission } from '../sign-up/sign-up.service';
import type { AccountRepository } from './account.repository';
import type { PasswordAttempts } from './password-attempts';

/**
 * Whether an account holds a permission: its listed core permissions, or one every account holds
 * (every type permission among them, which no list names).
 */
export function holdsPermission({ permissions }: AccountWithPermissions, permission: string) {
  return isBaseAccountPermission(permission) || (permissions as string[]).includes(permission);
}

/** A generated avatar drawn from a fresh seed: never the account id, so it can be redrawn. */
const newGeneratedAvatar = (): AvatarReference => `generated:${randomUUID()}`;

/** Without at least one account able to edit grants, nobody could ever fix permissions. */
const GUARDIAN_PERMISSION: Permission = 'admin:accounts:write';

/** Where uploaded avatars are kept: public files of the core storage. */
export interface AvatarFiles {
  /** Stores (and normalises) a picture; returns its file id. */
  store: (picture: Blob) => Promise<string>;
  /** Deletes a picture that is no longer used, if it still exists. */
  discard: (fileId: string) => void;
}

export interface AccountServiceOptions {
  accounts: AccountRepository;
  /**
   * Called when an account's permissions change or the account disappears, so every OIDC
   * session, grant and token issued for it stops being valid.
   */
  revokeGrants: (accountId: string) => void;
  /** Signs the account out of every device but the browser holding `keptSessionToken`. */
  endOtherDevices: (accountId: string, keptSessionToken: string) => void;
  /** What limits the guesses at a password. */
  passwordAttempts: PasswordAttempts;
  avatarFiles: AvatarFiles;
  /** Tells the enrolled apps an account is gone, so they drop its data (never throws). */
  notifyAppsOfDeletion: (accountId: string) => void;
  /**
   * Drops the shares an account gave and holds, just before it goes, so whom they concerned
   * hears of it (live updates).
   */
  forgetShares: (accountId: string) => void;
  /**
   * Tells the enrolled apps an account's name, email, avatar or language changed, so their
   * sessions take it at once (never throws nor waits).
   */
  notifyAppsOfUpdate: (accountId: string) => void;
  /** Writes to the activity log (never throws). */
  recordActivity: RecordActivity;
  /**
   * Whether an account of this address may be created now (throws a 403 saying why otherwise),
   * and what to use up once it is (an invitation). Called with no await before the creation.
   */
  admitRegistration: (request: { email: string; invitation: string | undefined }) => Admission;
  /** Argon2's cost for new password hashes (its defaults when absent: tests lower it). */
  passwordHashing?: Options;
}

export function createAccountService({
  accounts,
  admitRegistration,
  revokeGrants,
  endOtherDevices,
  passwordAttempts,
  avatarFiles,
  notifyAppsOfDeletion,
  forgetShares,
  notifyAppsOfUpdate,
  recordActivity,
  passwordHashing,
}: AccountServiceOptions) {
  const hash = (password: string) => argonHash(password, passwordHashing);
  /** Verified against for unknown emails too, so timing does not reveal which emails exist. */
  const decoyPasswordHash = hash('decoy password');

  function getWithPermissions(accountId: string): AccountWithPermissions {
    const found = accounts.findWithPermissions(accountId);
    if (!found) throw new HTTPException(404, { message: 'Account not found.' });
    return found;
  }

  function assertEmailAvailable(email: string, accountId?: string) {
    const owner = accounts.findByEmail(email);
    if (owner && owner.id !== accountId) {
      throw new HTTPException(409, { message: 'An account already uses this email.' });
    }
  }

  /** Re-authentication before a sensitive change of the signed-in account. */
  async function verifyPassword(accountId: string, password: string) {
    const passwordHash = accounts.findPasswordHash(accountId);
    if (!passwordHash) throw new HTTPException(404, { message: 'Account not found.' });
    const key = `account:${accountId}`;
    passwordAttempts.begin(key);
    // 403, not 401: the browser session is valid, only this confirmation failed.
    if (!(await verify(passwordHash, password))) {
      throw new HTTPException(403, { message: 'The password is wrong.' });
    }
    passwordAttempts.succeeded(key);
  }

  /** The new password of an account, and when it was set. */
  function setPasswordHash(accountId: string, passwordHash: string) {
    accounts.update(accountId, { passwordHash, passwordChangedAt: new Date() });
  }

  function isLastGuardian(accountId: string, permissions: readonly Permission[]): boolean {
    return (
      getWithPermissions(accountId).permissions.includes(GUARDIAN_PERMISSION) &&
      !permissions.includes(GUARDIAN_PERMISSION) &&
      accounts.countWithPermission(GUARDIAN_PERMISSION) <= 1
    );
  }

  function discardAvatar({ avatar }: Account) {
    if (avatar.kind === 'file') avatarFiles.discard(avatar.fileId);
  }

  /** Sets the avatar of an existing account; its previous uploaded picture is deleted. */
  function replaceAvatar(account: Account, avatar: AvatarReference): AccountWithPermissions {
    accounts.update(account.id, { avatar });
    discardAvatar(account);
    notifyAppsOfUpdate(account.id);
    return getWithPermissions(account.id);
  }

  return {
    getWithPermissions,
    isLastGuardian,
    verifyPassword,
    hashPassword: hash,
    setPasswordHash,

    findWithPermissions(accountId: string): AccountWithPermissions | undefined {
      return accounts.findWithPermissions(accountId);
    },

    /** The very first account administers the platform; every account holds the base permissions. */
    async register({
      email,
      name,
      password,
      invitation,
    }: RegistrationInput): Promise<AccountWithPermissions> {
      const passwordHash = await hash(password);
      // No await below: the checks, the insert and using the invitation up run atomically on
      // the single JS thread.
      const admission = admitRegistration({ email, invitation });
      assertEmailAvailable(email);
      const permissions = accounts.count() === 0 ? ADMIN_PERMISSIONS : [];
      const accountId = accounts.create({
        email,
        name,
        passwordHash,
        avatar: newGeneratedAvatar(),
        permissions,
      });
      admission.commit(accountId);
      const registered = getWithPermissions(accountId);
      recordActivity({
        action: 'account:registered',
        accountId,
        ...(admission.invitationId && { details: { invitationId: admission.invitationId } }),
      });
      return registered;
    },

    async authenticate({ email, password }: SignInInput): Promise<AccountWithPermissions> {
      // By address, whether an account has it or not: the answer says nothing of which exist.
      const key = `email:${email}`;
      passwordAttempts.begin(key);
      const credentials = accounts.findCredentials(email);
      const isValid = await verify(
        credentials?.passwordHash ?? (await decoyPasswordHash),
        password,
      );
      if (!credentials || !isValid) {
        recordActivity({
          action: 'account:sign-in-failed',
          level: 'warn',
          accountId: credentials?.accountId ?? null,
          // The address tried, so attempts on unknown accounts stay visible. Never the password.
          details: { email },
        });
        throw new HTTPException(401, { message: 'Wrong email or password.' });
      }
      passwordAttempts.succeeded(key);
      recordActivity({ action: 'account:signed-in', accountId: credentials.accountId });
      return getWithPermissions(credentials.accountId);
    },

    list(): AccountWithPermissions[] {
      return accounts.listWithPermissions();
    },

    /** The directory: a few accounts matching a name or an email, to share with them. */
    searchDirectory(search: string): Account[] {
      return accounts.search(search, DIRECTORY_SEARCH_LIMIT);
    },

    /** The directory's latest accounts first, when it holds `limit` accounts at most. */
    latestInSmallDirectory(limit: number): Account[] {
      return accounts.count() > limit ? [] : accounts.listLatest(limit);
    },

    /** The directory: the accounts that still exist among `ids`. */
    findInDirectory(ids: readonly string[]): Account[] {
      return accounts.listByIds(ids);
    },

    /** `changedBy`: the administrator making the change, recorded in the activity log. */
    updatePermissions(
      accountId: string,
      permissions: readonly AdminPermission[],
      changedBy: string,
    ): AccountWithPermissions {
      // Nobody edits their own grants: no accidental lock-out, and every change has a witness.
      if (accountId === changedBy) {
        throw new HTTPException(403, {
          message: 'You cannot change your own permissions: ask another administrator.',
        });
      }
      const previous = getWithPermissions(accountId).permissions.filter(isAdminPermission);
      // Nobody gives or takes what they lack, nor touches who administers more than they do.
      const held: readonly string[] = getWithPermissions(changedBy).permissions;
      if (![...previous, ...permissions].every((permission) => held.includes(permission))) {
        throw new HTTPException(403, {
          message: 'You can only give or take permissions you have yourself.',
        });
      }
      if (isLastGuardian(accountId, permissions)) {
        throw new HTTPException(409, {
          message: `At least one account must keep "${GUARDIAN_PERMISSION}".`,
        });
      }
      accounts.replacePermissions(accountId, permissions);
      revokeGrants(accountId);
      recordActivity({
        action: 'admin:permissions-changed',
        accountId: changedBy,
        details: {
          targetAccountId: accountId,
          added: permissions.filter((permission) => !previous.includes(permission)),
          removed: previous.filter((permission) => !permissions.includes(permission)),
        },
      });
      return getWithPermissions(accountId);
    },

    /** When the password was last changed: `null` for the one it was made with. */
    findPasswordChangedAt(accountId: string): Date | null {
      return accounts.findPasswordChangedAt(accountId);
    },

    /** How the account wants the platform to look and speak, in every app. */
    findPreferences(accountId: string): AccountPreferences | undefined {
      return accounts.findPreferences(accountId);
    },

    /**
     * The account's own preferences: the core's web client takes them at once, and the apps,
     * told, at their next request (their sessions' new ID tokens carry them).
     */
    updatePreferences(accountId: string, update: AccountPreferencesUpdate): AccountPreferences {
      getWithPermissions(accountId);
      const { notifications, ...columns } = update;
      const changes = {
        ...Object.fromEntries(Object.entries(columns).filter(([, value]) => value !== undefined)),
        ...(notifications !== undefined && { notificationLevel: notifications }),
      };
      if (Object.keys(changes).length > 0) accounts.update(accountId, changes);
      notifyAppsOfUpdate(accountId);
      const preferences = accounts.findPreferences(accountId);
      if (!preferences) throw new HTTPException(404, { message: 'Account not found.' });
      return preferences;
    },

    /** The signed-in account changing its own name or email. */
    updateProfile(accountId: string, { name, email }: AccountUpdate): AccountWithPermissions {
      getWithPermissions(accountId);
      if (email !== undefined) assertEmailAvailable(email, accountId);
      accounts.update(accountId, { name, email });
      notifyAppsOfUpdate(accountId);
      recordActivity({
        action: 'account:profile-updated',
        accountId,
        details: {
          fields: [
            ...(name !== undefined ? ['name'] : []),
            ...(email !== undefined ? ['email'] : []),
          ],
        },
      });
      return getWithPermissions(accountId);
    },

    /** Other devices are signed out: whoever knew the old password is. */
    async changePassword(
      accountId: string,
      { currentPassword, newPassword }: PasswordChange,
      keptSessionToken: string,
    ) {
      await verifyPassword(accountId, currentPassword);
      setPasswordHash(accountId, await hash(newPassword));
      endOtherDevices(accountId, keptSessionToken);
      recordActivity({ action: 'account:password-changed', accountId });
    },

    async uploadAvatar(accountId: string, picture: Blob): Promise<AccountWithPermissions> {
      getWithPermissions(accountId);
      const fileId = await avatarFiles.store(picture);
      // Read again after the upload: the account may have changed or disappeared meanwhile.
      const account = accounts.findById(accountId);
      if (!account) {
        avatarFiles.discard(fileId);
        throw new HTTPException(404, { message: 'Account not found.' });
      }
      return replaceAvatar(account, `file:${fileId}`);
    },

    /** Switches to the generated face of `seed` (picked by the person among previews). */
    regenerateAvatar(accountId: string, seed: string): AccountWithPermissions {
      const { account } = getWithPermissions(accountId);
      return replaceAvatar(account, `generated:${seed}`);
    },

    /**
     * Deletes the account for good, unless the platform would be left without a guardian. Whoever
     * asks has confirmed the password already.
     */
    delete(accountId: string) {
      if (isLastGuardian(accountId, [])) {
        throw new HTTPException(409, {
          message: `This is the last account holding "${GUARDIAN_PERMISSION}": grant it to another account first.`,
        });
      }
      const { account } = getWithPermissions(accountId);
      forgetShares(accountId);
      accounts.delete(accountId);
      revokeGrants(accountId);
      discardAvatar(account);
      notifyAppsOfDeletion(accountId);
      // The account's name is gone with it: the event keeps who it was.
      recordActivity({
        action: 'account:deleted',
        accountId,
        details: { name: account.name, email: account.email },
      });
    },
  };
}

export type AccountService = ReturnType<typeof createAccountService>;
