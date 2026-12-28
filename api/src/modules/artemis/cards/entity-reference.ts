import { createHash } from 'node:crypto';
import type { EntityRef } from '@ismou-workspace/contracts';

/** The ref a thing is named by, the same every time it is met. */
export function thingRefOf({ type, providerId, ownerId, id }: EntityRef): string {
  const hash = createHash('sha256').update(JSON.stringify([type, providerId, ownerId, id]));
  return `t${hash.digest('hex').slice(0, 10)}`;
}
