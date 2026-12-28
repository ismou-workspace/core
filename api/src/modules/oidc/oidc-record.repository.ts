import { and, eq, gt, isNull, lte, or, sql } from 'drizzle-orm';
import type { AdapterPayload } from 'oidc-provider';
import type { CoreDatabase } from '../../database/core-database';
import { oidcRecords } from './oidc-record.entity';

const notExpired = (now: Date) => or(isNull(oidcRecords.expiresAt), gt(oidcRecords.expiresAt, now));

/** Persistence of `oidc-provider` models, keyed by model name and id. */
export function createOidcRecordRepository(database: CoreDatabase) {
  function findWhere(model: string, condition: ReturnType<typeof eq>): AdapterPayload | undefined {
    return database
      .select({ payload: oidcRecords.payload })
      .from(oidcRecords)
      .where(and(eq(oidcRecords.model, model), condition, notExpired(new Date())))
      .get()?.payload;
  }

  return {
    /** Creates or overwrites a record. Without `ttlMs`, it never expires. */
    replace(model: string, id: string, payload: AdapterPayload, ttlMs?: number) {
      const now = new Date();
      const record = {
        payload,
        grantId: payload.grantId ?? null,
        uid: payload.uid ?? null,
        userCode: payload.userCode ?? null,
        accountId: payload.accountId ?? null,
        clientId: payload.clientId ?? null,
        expiresAt: ttlMs ? new Date(now.getTime() + ttlMs) : null,
      };
      database.delete(oidcRecords).where(lte(oidcRecords.expiresAt, now)).run();
      database
        .insert(oidcRecords)
        .values({ model, id, ...record })
        .onConflictDoUpdate({ target: [oidcRecords.model, oidcRecords.id], set: record })
        .run();
    },

    find: (model: string, id: string) => findWhere(model, eq(oidcRecords.id, id)),
    findByUid: (model: string, uid: string) => findWhere(model, eq(oidcRecords.uid, uid)),

    listByAccount(model: string, accountId: string): AdapterPayload[] {
      return database
        .select({ payload: oidcRecords.payload })
        .from(oidcRecords)
        .where(
          and(
            eq(oidcRecords.model, model),
            eq(oidcRecords.accountId, accountId),
            notExpired(new Date()),
          ),
        )
        .all()
        .map(({ payload }) => payload);
    },
    findByUserCode: (model: string, userCode: string) =>
      findWhere(model, eq(oidcRecords.userCode, userCode)),

    /** Atomically marks a record consumed; a second consumption fails (no concurrent reuse). */
    consume(model: string, id: string) {
      const { changes } = database
        .update(oidcRecords)
        .set({
          // oidc-provider expects `consumed` as epoch seconds.
          payload: sql`json_set(${oidcRecords.payload}, '$.consumed', ${Math.floor(Date.now() / 1000)})`,
        })
        .where(
          and(
            eq(oidcRecords.model, model),
            eq(oidcRecords.id, id),
            sql`json_extract(${oidcRecords.payload}, '$.consumed') IS NULL`,
          ),
        )
        .run();
      if (changes === 0) throw new Error(`${model} ${id} is already consumed or unknown.`);
    },

    delete(model: string, id: string) {
      database
        .delete(oidcRecords)
        .where(and(eq(oidcRecords.model, model), eq(oidcRecords.id, id)))
        .run();
    },

    deleteByGrantId(grantId: string) {
      database.delete(oidcRecords).where(eq(oidcRecords.grantId, grantId)).run();
    },

    /** Drops a grant and every token issued under it. */
    deleteGrant(grantId: string) {
      database
        .delete(oidcRecords)
        .where(
          or(
            eq(oidcRecords.grantId, grantId),
            and(eq(oidcRecords.model, 'Grant'), eq(oidcRecords.id, grantId)),
          ),
        )
        .run();
    },

    /** Drops every session, grant and token of an account. */
    deleteByAccountId(accountId: string) {
      database.delete(oidcRecords).where(eq(oidcRecords.accountId, accountId)).run();
    },

    /** Drops every grant and token issued to a client. */
    deleteByClientId(clientId: string) {
      database.delete(oidcRecords).where(eq(oidcRecords.clientId, clientId)).run();
    },
  };
}

export type OidcRecordRepository = ReturnType<typeof createOidcRecordRepository>;
