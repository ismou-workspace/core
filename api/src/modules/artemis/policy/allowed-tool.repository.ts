import { and, asc, eq } from 'drizzle-orm';
import type { ArtemisDatabase } from '../artemis-database';
import { allowedTools } from './allowed-tool.entity';

export function createAllowedToolRepository(database: ArtemisDatabase) {
  const of = (accountId: string, tool: string) =>
    and(eq(allowedTools.accountId, accountId), eq(allowedTools.tool, tool));

  return {
    has(accountId: string, tool: string): boolean {
      return database.select().from(allowedTools).where(of(accountId, tool)).get() !== undefined;
    },

    list(accountId: string): { tool: string; createdAt: Date }[] {
      return database
        .select({ tool: allowedTools.tool, createdAt: allowedTools.createdAt })
        .from(allowedTools)
        .where(eq(allowedTools.accountId, accountId))
        .orderBy(asc(allowedTools.tool))
        .all();
    },

    add(accountId: string, tool: string, createdAt = new Date()): void {
      database
        .insert(allowedTools)
        .values({ accountId, tool, createdAt })
        .onConflictDoNothing()
        .run();
    },

    remove(accountId: string, tool: string): void {
      database.delete(allowedTools).where(of(accountId, tool)).run();
    },

    deleteByAccount(accountId: string): void {
      database.delete(allowedTools).where(eq(allowedTools.accountId, accountId)).run();
    },
  };
}

export type AllowedToolRepository = ReturnType<typeof createAllowedToolRepository>;
