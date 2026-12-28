import type { DelegablePermission, EntityTypeDefinition } from '@ismou-workspace/contracts';
import { PermissionRow } from '@ismou-workspace/ui';
import { AddressBookIcon, CubeIcon, type Icon, SparkleIcon, UserIcon } from '@phosphor-icons/react';
import { usePermissionGroups } from '../../shared/permissions/use-permission-groups';
import { useMessages } from '../../translations';

/** A core family's icon; a type's family has the general one. */
const FAMILY_ICONS: Readonly<Record<string, Icon>> = {
  account: UserIcon,
  artemis: SparkleIcon,
  directory: AddressBookIcon,
};

export interface PermissionFamiliesProps {
  permissions: readonly DelegablePermission[];
  /** Those marked "New". */
  fresh: ReadonlySet<DelegablePermission>;
  types: readonly EntityTypeDefinition[];
}

/** What an app receives, by family, each right with its line; the new ones first. */
export function PermissionFamilies({ permissions, fresh, types }: PermissionFamiliesProps) {
  const isNew = (permission: string) => fresh.has(permission as DelegablePermission);
  const groups = usePermissionGroups(permissions, types);
  const ordered = groups
    .map((group) => ({
      ...group,
      permissions: [...group.permissions].sort(
        (a, b) => Number(isNew(b.permission)) - Number(isNew(a.permission)),
      ),
    }))
    .sort(
      (a, b) =>
        Number(b.permissions.some((p) => isNew(p.permission))) -
        Number(a.permissions.some((p) => isNew(p.permission))),
    );

  return ordered.map((group) => (
    <section key={group.id} aria-label={group.heading}>
      <h3 className="px-5 pt-2 pb-1 font-medium">{group.heading}</h3>
      <ul>
        {group.permissions.map(({ permission, label, description }) => (
          <PermissionRow
            key={permission}
            label={label}
            {...(description && { description })}
            icon={FAMILY_ICONS[group.id] ?? CubeIcon}
            isNew={isNew(permission)}
          />
        ))}
      </ul>
    </section>
  ));
}

export interface RightsProps {
  permissions: readonly DelegablePermission[];
  newPermissions: readonly DelegablePermission[];
  types: readonly EntityTypeDefinition[];
}

/** One app's rights: what it asks now, and, folded, what it already has. */
export function Rights({ permissions, newPermissions, types }: RightsProps) {
  const t = useMessages().signIn.consent;
  const fresh = new Set(newPermissions);
  const given = permissions.filter((permission) => !fresh.has(permission));
  // The first time, everything is new: nothing is told apart.
  if (given.length === 0 || fresh.size === 0) {
    return <PermissionFamilies permissions={permissions} fresh={new Set()} types={types} />;
  }
  return (
    <>
      <PermissionFamilies permissions={newPermissions} fresh={fresh} types={types} />
      <details>
        <summary className="min-h-11 cursor-pointer px-5 py-2 text-grey">
          {t.alreadyAllowed}
        </summary>
        <PermissionFamilies permissions={given} fresh={new Set()} types={types} />
      </details>
    </>
  );
}
