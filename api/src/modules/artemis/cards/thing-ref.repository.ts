import type { EntityPointer, EntityRef } from '@ismou-workspace/contracts';
import { and, eq } from 'drizzle-orm';
import type { ArtemisDatabase } from '../artemis-database';
import { thingRefOf } from './entity-reference';
import { thingRefs } from './thing-ref.entity';

/** A thing an account was shown, and the share it is reached through. */
export interface Thing {
  entity: EntityRef;
  via: EntityPointer | null;
}

export function createThingRefRepository(database: ArtemisDatabase) {
  return {
    /** Keeps the thing under its ref, for this account alone. */
    save(accountId: string, { entity, via }: Thing): string {
      const ref = thingRefOf(entity);
      const values = {
        type: entity.type,
        providerId: entity.providerId,
        ownerId: entity.ownerId,
        entityId: entity.id,
        via,
        seenAt: new Date(),
      };
      database
        .insert(thingRefs)
        .values({ accountId, ref, ...values })
        .onConflictDoUpdate({ target: [thingRefs.accountId, thingRefs.ref], set: values })
        .run();
      return ref;
    },

    /** The thing of a ref the account was given; another account's is unknown. */
    find(accountId: string, ref: string): Thing | undefined {
      const row = database
        .select()
        .from(thingRefs)
        .where(and(eq(thingRefs.accountId, accountId), eq(thingRefs.ref, ref)))
        .get();
      return (
        row && {
          entity: {
            type: row.type,
            providerId: row.providerId,
            ownerId: row.ownerId,
            id: row.entityId,
          },
          via: row.via,
        }
      );
    },

    deleteByAccount(accountId: string): void {
      database.delete(thingRefs).where(eq(thingRefs.accountId, accountId)).run();
    },
  };
}

export type ThingRefRepository = ReturnType<typeof createThingRefRepository>;
