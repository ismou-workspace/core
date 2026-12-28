import {
  allPermissions,
  type DelegablePermission,
  typePermission,
} from '@ismou-workspace/contracts';
import type { EntityTypeService } from '../entity-types/entity-type.service';

/** What Artemis does with entities: it shares none. */
const ARTEMIS_TYPE_PERMISSIONS = ['read', 'write', 'send'];

/**
 * What Artemis uses for an account: every entity type there is now, to read, change and send
 * (each send still allowed by the person first).
 */
export function createArtemisScope(entityTypes: Pick<EntityTypeService, 'byId'>) {
  return (): DelegablePermission[] => [
    'account:read',
    ...[...entityTypes.byId().values()].flatMap((type) =>
      allPermissions(type)
        .filter((permission) => ARTEMIS_TYPE_PERMISSIONS.includes(permission))
        .map((permission) => typePermission(type.id, permission)),
    ),
  ];
}

export type ArtemisScope = ReturnType<typeof createArtemisScope>;
