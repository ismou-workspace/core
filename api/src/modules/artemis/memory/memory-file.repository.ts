import { and, asc, eq, isNotNull, isNull, lt } from 'drizzle-orm';
import type { ArtemisDatabase } from '../artemis-database';
import { memoryFiles } from './memory-file.entity';

export type MemoryFileRecord = typeof memoryFiles.$inferSelect;

export function createMemoryFileRepository(database: ArtemisDatabase) {
  const own = (accountId: string, name: string) =>
    and(eq(memoryFiles.accountId, accountId), eq(memoryFiles.name, name));

  return {
    find(accountId: string, name: string): MemoryFileRecord | undefined {
      return database
        .select()
        .from(memoryFiles)
        .where(and(own(accountId, name), isNull(memoryFiles.removedAt)))
        .get();
    },

    /** A file forgotten and not deleted yet. */
    findRemoved(accountId: string, name: string): MemoryFileRecord | undefined {
      return database
        .select()
        .from(memoryFiles)
        .where(and(own(accountId, name), isNotNull(memoryFiles.removedAt)))
        .get();
    },

    /** The files forgotten before `before`, of every account. */
    removedBefore(before: Date): MemoryFileRecord[] {
      return database.select().from(memoryFiles).where(lt(memoryFiles.removedAt, before)).all();
    },

    /** The account's files, by name. */
    list(accountId: string): MemoryFileRecord[] {
      return database
        .select()
        .from(memoryFiles)
        .where(and(eq(memoryFiles.accountId, accountId), isNull(memoryFiles.removedAt)))
        .orderBy(asc(memoryFiles.name))
        .all();
    },

    save(record: MemoryFileRecord): void {
      database
        .insert(memoryFiles)
        .values(record)
        .onConflictDoUpdate({ target: [memoryFiles.accountId, memoryFiles.name], set: record })
        .run();
    },

    /** Every file the account has, the forgotten ones included. */
    listAll(accountId: string): MemoryFileRecord[] {
      return database.select().from(memoryFiles).where(eq(memoryFiles.accountId, accountId)).all();
    },

    delete(accountId: string, name: string): void {
      database.delete(memoryFiles).where(own(accountId, name)).run();
    },
  };
}

export type MemoryFileRepository = ReturnType<typeof createMemoryFileRepository>;
