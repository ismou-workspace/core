import { and, eq, gt } from 'drizzle-orm';
import type { CoreDatabase } from '../../database/core-database';
import { passwordResets } from './password-reset.entity';

export type PasswordReset = typeof passwordResets.$inferSelect;

export function createPasswordResetRepository(database: CoreDatabase) {
  const usable = (tokenHash: string, now: Date) =>
    and(eq(passwordResets.tokenHash, tokenHash), gt(passwordResets.expiresAt, now));

  return {
    /** The account's link: the one it had, if any, stops working. */
    replace(reset: PasswordReset) {
      database
        .insert(passwordResets)
        .values(reset)
        .onConflictDoUpdate({ target: passwordResets.accountId, set: reset })
        .run();
    },

    find(tokenHash: string, now: Date): PasswordReset | undefined {
      return database.select().from(passwordResets).where(usable(tokenHash, now)).get();
    },

    delete(tokenHash: string) {
      database.delete(passwordResets).where(eq(passwordResets.tokenHash, tokenHash)).run();
    },
  };
}

export type PasswordResetRepository = ReturnType<typeof createPasswordResetRepository>;
