import type { EntityPointer, EntityRef } from '@ismou-workspace/contracts';
import { and, asc, desc, eq, inArray, or } from 'drizzle-orm';
import type { CoreDatabase } from '../../database/core-database';
import { entityShares } from './entity-share.entity';

/** One account's share of one entity. */
export interface EntityShareRecord {
  entity: EntityRef;
  accountId: string;
  /** Complete: everything they build on is included. */
  permissions: string[];
  /** `null` once that account no longer exists. */
  grantedBy: string | null;
  grantedAt: Date;
}

type EntityShareRow = typeof entityShares.$inferSelect;

const toRecord = (row: EntityShareRow): EntityShareRecord => ({
  entity: { type: row.type, providerId: row.providerId, ownerId: row.ownerId, id: row.entityId },
  accountId: row.accountId,
  permissions: row.permissions,
  grantedBy: row.grantedBy,
  grantedAt: row.grantedAt,
});

const onEntity = ({ type, providerId, ownerId, id }: EntityRef) =>
  and(
    eq(entityShares.type, type),
    eq(entityShares.providerId, providerId),
    eq(entityShares.ownerId, ownerId),
    eq(entityShares.entityId, id),
  );

export function createEntityShareRepository(database: CoreDatabase) {
  return {
    find(entity: EntityRef, accountId: string): EntityShareRecord | undefined {
      const row = database
        .select()
        .from(entityShares)
        .where(and(onEntity(entity), eq(entityShares.accountId, accountId)))
        .get();
      return row && toRecord(row);
    },

    /** The shares of one entity, oldest first. */
    listForEntity(entity: EntityRef): EntityShareRecord[] {
      return database
        .select()
        .from(entityShares)
        .where(onEntity(entity))
        .orderBy(asc(entityShares.grantedAt), asc(entityShares.accountId))
        .all()
        .map(toRecord);
    },

    /** The shares of these entities of one provider and owner (an entity and its ancestors). */
    listForEntities(
      providerId: string,
      ownerId: string,
      pointers: readonly EntityPointer[],
    ): EntityShareRecord[] {
      if (!pointers.length) return [];
      return database
        .select()
        .from(entityShares)
        .where(
          and(
            eq(entityShares.providerId, providerId),
            eq(entityShares.ownerId, ownerId),
            or(
              ...pointers.map((pointer) =>
                and(eq(entityShares.type, pointer.type), eq(entityShares.entityId, pointer.id)),
              ),
            ),
          ),
        )
        .all()
        .map(toRecord);
    },

    /** The shares on an owner's entities of these types at one provider, whichever they are. */
    listForOwnerTypes(
      providerId: string,
      ownerId: string,
      types: readonly string[],
    ): EntityShareRecord[] {
      if (!types.length) return [];
      return database
        .select()
        .from(entityShares)
        .where(
          and(
            eq(entityShares.providerId, providerId),
            eq(entityShares.ownerId, ownerId),
            inArray(entityShares.type, [...types]),
          ),
        )
        .all()
        .map(toRecord);
    },

    /** The shares an account holds on entities of these types. */
    listForAccount(accountId: string, types: readonly string[]): EntityShareRecord[] {
      if (!types.length) return [];
      return database
        .select()
        .from(entityShares)
        .where(and(eq(entityShares.accountId, accountId), inArray(entityShares.type, [...types])))
        .orderBy(asc(entityShares.grantedAt), asc(entityShares.entityId))
        .all()
        .map(toRecord);
    },

    /** The shares on an account's own entities of the type, latest first. */
    listForOwner(ownerId: string, type: string): EntityShareRecord[] {
      return database
        .select()
        .from(entityShares)
        .where(and(eq(entityShares.ownerId, ownerId), eq(entityShares.type, type)))
        .orderBy(desc(entityShares.grantedAt), asc(entityShares.accountId))
        .all()
        .map(toRecord);
    },

    /** The accounts this one shared with, or that shared with it, latest first, once each. */
    listPartners(accountId: string): string[] {
      const rows = database
        .select({ ownerId: entityShares.ownerId, accountId: entityShares.accountId })
        .from(entityShares)
        .where(or(eq(entityShares.ownerId, accountId), eq(entityShares.accountId, accountId)))
        .orderBy(desc(entityShares.grantedAt))
        .all();
      return [
        ...new Set(rows.map((row) => (row.ownerId === accountId ? row.accountId : row.ownerId))),
      ];
    },

    /** Grants a share, or replaces its permissions (and who granted them, when). */
    replace({ entity, accountId, permissions, grantedBy, grantedAt }: EntityShareRecord) {
      const changes = { permissions, grantedBy, grantedAt };
      database
        .insert(entityShares)
        .values({
          type: entity.type,
          providerId: entity.providerId,
          ownerId: entity.ownerId,
          entityId: entity.id,
          accountId,
          ...changes,
        })
        .onConflictDoUpdate({
          target: [
            entityShares.type,
            entityShares.providerId,
            entityShares.ownerId,
            entityShares.entityId,
            entityShares.accountId,
          ],
          set: changes,
        })
        .run();
    },

    delete(entity: EntityRef, accountId: string) {
      database
        .delete(entityShares)
        .where(and(onEntity(entity), eq(entityShares.accountId, accountId)))
        .run();
    },

    /** Drops every share of an entity (it is gone): those it was shared with. */
    deleteForEntity(entity: EntityRef): string[] {
      return database
        .delete(entityShares)
        .where(onEntity(entity))
        .returning({ accountId: entityShares.accountId })
        .all()
        .map((row) => row.accountId);
    },

    /** Drops every share an account gave or holds (it is going): the shares dropped. */
    deleteForAccount(accountId: string): EntityShareRecord[] {
      return database
        .delete(entityShares)
        .where(or(eq(entityShares.ownerId, accountId), eq(entityShares.accountId, accountId)))
        .returning()
        .all()
        .map(toRecord);
    },
  };
}

export type EntityShareRepository = ReturnType<typeof createEntityShareRepository>;
