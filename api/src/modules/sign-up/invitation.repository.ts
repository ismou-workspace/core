import { and, desc, eq, gt, isNull, lte, or } from 'drizzle-orm';
import { alias } from 'drizzle-orm/sqlite-core';
import type { CoreDatabase } from '../../database/core-database';
import { accounts } from '../accounts/account.entity';
import { accountInvitations } from './invitation.entity';

export interface NewInvitation {
  id: string;
  tokenHash: string;
  email: string | null;
  name: string | null;
  createdBy: string;
  createdAt: Date;
  expiresAt: Date;
}

export interface InvitationRecord {
  id: string;
  email: string | null;
  name: string | null;
  createdAt: Date;
  expiresAt: Date;
  usedAt: Date | null;
  createdBy: { id: string; name: string } | null;
  usedBy: { id: string; name: string } | null;
}

export interface UsableInvitation {
  id: string;
  email: string | null;
  name: string | null;
  invitedBy: string | null;
}

export function createInvitationRepository(database: CoreDatabase) {
  const creators = alias(accounts, 'creators');
  const users = alias(accounts, 'users');

  const records = () =>
    database
      .select({
        id: accountInvitations.id,
        email: accountInvitations.email,
        name: accountInvitations.name,
        createdAt: accountInvitations.createdAt,
        expiresAt: accountInvitations.expiresAt,
        usedAt: accountInvitations.usedAt,
        creatorId: creators.id,
        creatorName: creators.name,
        userId: users.id,
        userName: users.name,
      })
      .from(accountInvitations)
      .leftJoin(creators, eq(creators.id, accountInvitations.createdBy))
      .leftJoin(users, eq(users.id, accountInvitations.usedBy));

  type Row = Awaited<ReturnType<ReturnType<typeof records>['all']>>[number];
  const recordOf = (row: Row): InvitationRecord => ({
    id: row.id,
    email: row.email,
    name: row.name,
    createdAt: row.createdAt,
    expiresAt: row.expiresAt,
    usedAt: row.usedAt,
    createdBy:
      row.creatorId && row.creatorName ? { id: row.creatorId, name: row.creatorName } : null,
    usedBy: row.userId && row.userName ? { id: row.userId, name: row.userName } : null,
  });

  /** Unused and unexpired. */
  const usable = (now: Date) =>
    and(isNull(accountInvitations.usedAt), gt(accountInvitations.expiresAt, now));

  return {
    create(invitation: NewInvitation) {
      database.insert(accountInvitations).values(invitation).run();
    },

    find(id: string): InvitationRecord | undefined {
      const row = records().where(eq(accountInvitations.id, id)).get();
      return row && recordOf(row);
    },

    /** Newest first. */
    list(): InvitationRecord[] {
      return records().orderBy(desc(accountInvitations.createdAt)).all().map(recordOf);
    },

    /** The invitation of a token while it can be used, and who gave it. */
    findUsable(tokenHash: string, now: Date): UsableInvitation | undefined {
      return database
        .select({
          id: accountInvitations.id,
          email: accountInvitations.email,
          name: accountInvitations.name,
          invitedBy: accounts.name,
        })
        .from(accountInvitations)
        .leftJoin(accounts, eq(accounts.id, accountInvitations.createdBy))
        .where(and(eq(accountInvitations.tokenHash, tokenHash), usable(now)))
        .get();
    },

    /** Marks it used by `accountId`; `false` when it was used meanwhile, or expired. */
    consume(id: string, accountId: string, now: Date): boolean {
      const { changes } = database
        .update(accountInvitations)
        .set({ usedAt: now, usedBy: accountId })
        .where(and(eq(accountInvitations.id, id), usable(now)))
        .run();
      return changes === 1;
    },

    /** Deletes it while unused; `false` when it was used (it stays, as a record). */
    deleteUnused(id: string): boolean {
      const { changes } = database
        .delete(accountInvitations)
        .where(and(eq(accountInvitations.id, id), isNull(accountInvitations.usedAt)))
        .run();
      return changes === 1;
    },

    /** Forgets those used or expired before `before`. */
    deleteSettledBefore(before: Date) {
      database
        .delete(accountInvitations)
        .where(
          or(lte(accountInvitations.usedAt, before), lte(accountInvitations.expiresAt, before)),
        )
        .run();
    },
  };
}

export type InvitationRepository = ReturnType<typeof createInvitationRepository>;
