import {
  type Account,
  type AccountPreferences,
  type AvatarReference,
  CORE_PERMISSIONS,
  isAdminPermission,
  isBaseAccountPermission,
  type Locale,
  type Permission,
  parseAvatarReference,
} from '@ismou-workspace/contracts';
import type { AccountWithPermissions } from '@ismou-workspace/core-contracts';
import { asc, count, desc, eq, inArray, or, sql } from 'drizzle-orm';
import type { CoreDatabase } from '../../database/core-database';
import { publicFileUrl } from '../storage/public-file-url';
import { accounts } from './account.entity';
import { accountPermissions } from './account-permission.entity';

export interface NewAccount {
  email: string;
  name: string;
  passwordHash: string;
  avatar: AvatarReference;
  permissions: readonly Permission[];
}

export interface AccountCredentials {
  accountId: string;
  passwordHash: string;
}

export interface AccountChanges {
  email?: string;
  name?: string;
  passwordHash?: string;
  passwordChangedAt?: Date;
  avatar?: AvatarReference;
  locale?: Locale;
  compactRows?: boolean;
  reducedMotion?: boolean;
  notificationLevel?: AccountPreferences['notifications'];
}

const accountColumns = {
  id: accounts.id,
  email: accounts.email,
  name: accounts.name,
  avatar: accounts.avatar,
};

type AccountRow = Pick<typeof accounts.$inferSelect, keyof typeof accountColumns>;

export interface AccountRepositoryOptions {
  /** Public origin of the core, where uploaded avatars are served. */
  coreUrl: string;
}

type PermissionWriter = Pick<CoreDatabase, 'delete' | 'insert'>;

export function createAccountRepository(
  database: CoreDatabase,
  { coreUrl }: AccountRepositoryOptions,
) {
  const toAccount = ({ avatar, ...account }: AccountRow): Account => ({
    ...account,
    avatar: parseAvatarReference(avatar, (fileId) => publicFileUrl(coreUrl, fileId)),
  });

  function findById(id: string): Account | undefined {
    const row = database.select(accountColumns).from(accounts).where(eq(accounts.id, id)).get();
    return row && toAccount(row);
  }

  /**
   * The core permissions the account holds: every delegable one, plus its administration grants,
   * in canonical order. Type permissions are held by every account and never listed: no list of
   * them is complete, apps bring new types.
   */
  function listPermissions(accountId: string): Permission[] {
    const granted = new Set<Permission>(
      database
        .select({ permission: accountPermissions.permission })
        .from(accountPermissions)
        .where(eq(accountPermissions.accountId, accountId))
        .all()
        .map((row) => row.permission),
    );
    return CORE_PERMISSIONS.filter(
      (permission) =>
        isBaseAccountPermission(permission) ||
        (isAdminPermission(permission) && granted.has(permission)),
    );
  }

  function writePermissions(
    writer: PermissionWriter,
    accountId: string,
    permissions: readonly Permission[],
  ) {
    writer.delete(accountPermissions).where(eq(accountPermissions.accountId, accountId)).run();
    // Only administration is stored: every other permission is held by every account.
    const rows = [...new Set(permissions.filter(isAdminPermission))].map((permission) => ({
      accountId,
      permission,
    }));
    if (rows.length) writer.insert(accountPermissions).values(rows).run();
  }

  return {
    count(): number {
      return database.select({ total: count() }).from(accounts).get()?.total ?? 0;
    },

    /** When the first account was made: nothing was anyone's before. */
    firstCreatedAt(): Date | null {
      const row = database
        .select({ createdAt: accounts.createdAt })
        .from(accounts)
        .orderBy(accounts.createdAt)
        .limit(1)
        .get();
      return row?.createdAt ?? null;
    },

    /** Returns the id of the created account. */
    create({ permissions, ...account }: NewAccount): string {
      return database.transaction((transaction) => {
        const { id } = transaction
          .insert(accounts)
          .values({ ...account, createdAt: new Date() })
          .returning({ id: accounts.id })
          .get();
        writePermissions(transaction, id, permissions);
        return id;
      });
    },

    findById,

    findByEmail(email: string): Account | undefined {
      const row = database
        .select(accountColumns)
        .from(accounts)
        .where(eq(accounts.email, email))
        .get();
      return row && toAccount(row);
    },

    /**
     * Accounts whose name or email contains `search`, case-insensitively, by name. A plain
     * substring (`instr`): `%` and `_` typed by the account are not wildcards.
     */
    search(search: string, limit: number): Account[] {
      const needle = search.toLowerCase();
      return database
        .select(accountColumns)
        .from(accounts)
        .where(
          or(
            sql`instr(lower(${accounts.name}), ${needle}) > 0`,
            sql`instr(lower(${accounts.email}), ${needle}) > 0`,
          ),
        )
        .orderBy(asc(accounts.name), asc(accounts.email))
        .limit(limit)
        .all()
        .map(toAccount);
    },

    /** The latest accounts first. */
    listLatest(limit: number): Account[] {
      return database
        .select(accountColumns)
        .from(accounts)
        .orderBy(desc(accounts.createdAt), asc(accounts.email))
        .limit(limit)
        .all()
        .map(toAccount);
    },

    /** The accounts that exist among `ids`, by name. */
    listByIds(ids: readonly string[]): Account[] {
      if (ids.length === 0) return [];
      return database
        .select(accountColumns)
        .from(accounts)
        .where(inArray(accounts.id, [...ids]))
        .orderBy(asc(accounts.name), asc(accounts.email))
        .all()
        .map(toAccount);
    },

    findCredentials(email: string): AccountCredentials | undefined {
      return database
        .select({ accountId: accounts.id, passwordHash: accounts.passwordHash })
        .from(accounts)
        .where(eq(accounts.email, email))
        .get();
    },

    findPasswordChangedAt(accountId: string): Date | null {
      const found = database
        .select({ at: accounts.passwordChangedAt })
        .from(accounts)
        .where(eq(accounts.id, accountId))
        .get();
      return found?.at ?? null;
    },

    findPasswordHash(id: string): string | undefined {
      return database
        .select({ passwordHash: accounts.passwordHash })
        .from(accounts)
        .where(eq(accounts.id, id))
        .get()?.passwordHash;
    },

    findWithPermissions(id: string): AccountWithPermissions | undefined {
      const account = findById(id);
      return account ? { account, permissions: listPermissions(id) } : undefined;
    },

    listWithPermissions(): AccountWithPermissions[] {
      return database
        .select(accountColumns)
        .from(accounts)
        .orderBy(asc(accounts.name), asc(accounts.email))
        .all()
        .map((row) => ({ account: toAccount(row), permissions: listPermissions(row.id) }));
    },

    countWithPermission(permission: Permission): number {
      return (
        database
          .select({ total: count() })
          .from(accountPermissions)
          .where(eq(accountPermissions.permission, permission))
          .get()?.total ?? 0
      );
    },

    replacePermissions(accountId: string, permissions: readonly Permission[]) {
      database.transaction((transaction) => writePermissions(transaction, accountId, permissions));
    },

    /** How the account wants the platform to look and speak. */
    findPreferences(id: string): AccountPreferences | undefined {
      return database
        .select({
          locale: accounts.locale,
          compactRows: accounts.compactRows,
          reducedMotion: accounts.reducedMotion,
          notifications: accounts.notificationLevel,
        })
        .from(accounts)
        .where(eq(accounts.id, id))
        .get();
    },

    update(id: string, changes: AccountChanges) {
      database.update(accounts).set(changes).where(eq(accounts.id, id)).run();
    },

    /** Its permissions, browser sessions and pending enrollments go with it (foreign keys). */
    delete(id: string) {
      database.delete(accounts).where(eq(accounts.id, id)).run();
    },
  };
}

export type AccountRepository = ReturnType<typeof createAccountRepository>;
