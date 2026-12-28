import {
  type AnyTypePermission,
  type DeclarablePermission,
  type EntityTypeDefinition,
  isAnyTypePermission,
  isTypePermission,
  type Locale,
  parseTypePermission,
  READ_PERMISSION,
  type SettingsMedia,
} from '@ismou-workspace/contracts';
import type { EnrolledApp } from '@ismou-workspace/core-contracts';

/* What the pages about apps say of one: its picture, its permissions, its types. */

const CORE_PERMISSION_WORDS: Record<Locale, Record<string, string>> = {
  en: {
    'account:read': 'View profile',
    'account:write': 'Edit profile',
    'artemis:use': 'Use Artemis',
    'directory:read': 'Find users',
  },
  fr: {
    'account:read': 'Voir le profil',
    'account:write': 'Modifier le profil',
    'artemis:use': 'Utiliser Artemis',
    'directory:read': 'Trouver des utilisateurs',
  },
};

const EVERY_TYPE: Record<Locale, string> = { en: 'Every type', fr: 'Tous les types' };

const messagesOf = (type: EntityTypeDefinition, locale: Locale) =>
  type.messages[locale] ?? type.messages.en;

export const typeName = (type: EntityTypeDefinition, locale: Locale) =>
  messagesOf(type, locale)?.name ?? type.id;

export const operationName = (type: EntityTypeDefinition, operation: string, locale: Locale) =>
  messagesOf(type, locale)?.operations?.[operation] ?? operation;

/** A permission in words: an app's own types read in their own. */
export function permissionName(
  permission: DeclarablePermission,
  types: ReadonlyMap<string, EntityTypeDefinition>,
  locale: Locale,
): string {
  if (isAnyTypePermission(permission)) {
    return `${EVERY_TYPE[locale]}: ${(permission as AnyTypePermission).slice(2)}`;
  }
  if (!isTypePermission(permission)) {
    return CORE_PERMISSION_WORDS[locale][permission] ?? permission;
  }
  const { type: typeId, permission: name } = parseTypePermission(permission);
  const type = types.get(typeId);
  const messages = type && messagesOf(type, locale);
  if (!type || !messages) return permission;
  return `${messages.plural ?? typeName(type, locale)}: ${messages.permissions?.[name]?.label ?? name}`;
}

/** Anything but reading: it can change things. */
export const isSensitive = (permission: DeclarablePermission) =>
  permission.slice(permission.lastIndexOf(':') + 1) !== READ_PERMISSION;

/** The core's copy of an app's icon; while it has none, the icon of an app. */
export function appMedia(
  { iconUrl }: Pick<EnrolledApp, 'iconUrl'>,
  coreUrl: string,
): SettingsMedia {
  const url = new URL(iconUrl);
  return url.origin === new URL(coreUrl).origin
    ? { image: `${url.pathname}${url.search}` }
    : { icon: 'squares-four' };
}
