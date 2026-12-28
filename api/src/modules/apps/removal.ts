/*
 * What is removed with its data kept can be brought back for a while: its row is only marked,
 * and purged once that delay ends.
 */

export const REMOVAL_UNDO_MS = 10 * 60 * 1000;
const PURGE_EVERY_MS = 60 * 1000;

/** Whether what was removed at `removedAt` can still be brought back. */
export const restorable = (removedAt: Date, now: Date) =>
  now.getTime() - removedAt.getTime() < REMOVAL_UNDO_MS;

/** Runs `purge` now, then every minute. */
export function scheduleRemovalPurge(purge: () => Promise<void> | void) {
  void purge();
  setInterval(() => void purge(), PURGE_EVERY_MS).unref();
}
