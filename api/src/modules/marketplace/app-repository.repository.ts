import { asc, eq } from 'drizzle-orm';
import type { CoreDatabase } from '../../database/core-database';
import { appRepositories } from './app-repository.entity';

/** A repository administrators added. */
export interface AppRepositoryRecord {
  id: string;
  url: string;
  addedAt: Date;
}

const toRecord = ({ id, url, addedAt }: typeof appRepositories.$inferSelect) => ({
  id,
  url,
  addedAt,
});

export function createAppRepositoryRepository(database: CoreDatabase) {
  return {
    list(): AppRepositoryRecord[] {
      return database
        .select()
        .from(appRepositories)
        .orderBy(asc(appRepositories.addedAt))
        .all()
        .map(toRecord);
    },

    find(id: string): AppRepositoryRecord | undefined {
      const row = database.select().from(appRepositories).where(eq(appRepositories.id, id)).get();
      return row && toRecord(row);
    },

    create(input: { url: string; addedBy: string | null }): AppRepositoryRecord {
      const row = database
        .insert(appRepositories)
        .values({ ...input, addedAt: new Date() })
        .returning()
        .get();
      return toRecord(row);
    },

    delete(id: string): boolean {
      return database.delete(appRepositories).where(eq(appRepositories.id, id)).run().changes > 0;
    },
  };
}

export type AppRepositoryRepository = ReturnType<typeof createAppRepositoryRepository>;
