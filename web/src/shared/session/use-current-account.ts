import type { Permission } from '@ismou-workspace/contracts';
import type { AccountWithPermissions } from '@ismou-workspace/core-contracts';
import { createContext, useContext } from 'react';

export const CurrentAccountContext = createContext<AccountWithPermissions | null>(null);

/** The signed-in account; only available below `SessionGate`. */
export function useCurrentAccount(): AccountWithPermissions {
  const current = useContext(CurrentAccountContext);
  if (!current) throw new Error('useCurrentAccount must be used below SessionGate.');
  return current;
}

export function useHasPermission(permission: Permission): boolean {
  return useCurrentAccount().permissions.includes(permission);
}
