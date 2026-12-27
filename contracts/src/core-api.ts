import {
  AccountPreferencesSchema,
  AccountSchema,
  AdminPermissionSchema,
  AppIdSchema,
  AppManifestSchema,
  DeclarablePermissionSchema,
  DelegablePermissionSchema,
  EntityTypeDefinitionSchema,
  EntityTypeIdSchema,
  PermissionSchema,
  ProvidedTypeSchema,
  ProviderPresentationSchema,
  SupportedKindSchema,
  WebUrlSchema,
} from '@ismou-workspace/contracts';
import { z } from 'zod';
import { InvitationTokenSchema } from './sign-up.ts';

/* Contract between the core web client and the core API: the core's own, never the apps'. */

/** Core web page the API redirects to when a browser must sign in (with `RETURN_TO_PARAM`). */
export const CORE_SIGN_IN_PAGE_PATH = '/sign-in';

/** Core web page creating an account: the first one, or with an invitation (`INVITATION_PARAM`). */
export const CORE_REGISTER_PAGE_PATH = '/register';

/** Home of the core's Account interface (the signed-in account managing itself). */
export const CORE_ACCOUNT_PAGE_PATH = '/account';

/** The core's home: Artemis. */
export const CORE_HOME_PAGE_PATH = '/';

/** Artemis's page framed by the apps' docks, and the page its sign-in popup returns to. */
export const CORE_ASSISTANT_EMBED_PATH = '/embed';
export const CORE_ASSISTANT_EMBED_SIGNED_IN_PATH = '/embed/signed-in';

/** Home of the core's Admin interface (platform administration). */
export const CORE_ADMIN_PAGE_PATH = '/admin';

/** The core's marketplace page (administrators): app repositories and installed apps. */
export const CORE_ADMIN_MARKETPLACE_PAGE_PATH = '/admin/marketplace';

/** Icons of the core's own interfaces (SVG, cacheable, embeddable cross-origin by apps). */
export const CORE_BRAND_ICON_PATHS = {
  artemis: '/brand/artemis.svg',
  account: '/brand/account.svg',
  admin: '/brand/admin.svg',
} as const;

/** Route patterns of the core API its own pages call. Fill `:params` with `fillPath`. */
export const CORE_WEB_API_PATHS = {
  /**
   * POST `RegistrationInput` → `CurrentAccountResponse` (and signs in): the first account, any
   * account while sign-up is open, or one with a valid invitation (403 otherwise).
   */
  registrations: '/api/registrations',
  /**
   * GET `RegistrationPolicyQuery` → `RegistrationPolicy`: public, what the sign-up page offers
   * (setting up the first account, open sign-up, or invitations only).
   */
  registrationPolicy: '/api/registrations/policy',
  /** GET → `SignUpSetting` (`admin:accounts:read`); PUT `SignUpSetting` (`admin:accounts:write`). */
  signUpSetting: '/api/settings/sign-up',
  /**
   * GET → `InvitationList` (`admin:accounts:read`); POST `InvitationInput` → `CreatedInvitation`
   * (`admin:accounts:write`): its link, shown this once.
   */
  invitations: '/api/invitations',
  /** DELETE → 204: revokes an invitation not used yet (`admin:accounts:write`). */
  invitation: '/api/invitations/:invitationId',
  /** POST `SignInInput` → `CurrentAccountResponse`. */
  sessions: '/api/sessions',
  /** GET → `CurrentAccountResponse`; DELETE signs out. */
  currentSession: '/api/sessions/current',
  /** The signed-in account managing itself. PATCH `AccountUpdate` → `AccountWithPermissions`; DELETE `AccountDeletion` → 204. */
  currentAccount: '/api/account',
  /** PUT `PasswordChange` → 204 (other browser sessions are signed out). */
  currentAccountPassword: '/api/account/password',
  /** PATCH `AccountPreferencesUpdate` → `AccountPreferences` (the language, in every app). */
  currentAccountPreferences: '/api/account/preferences',
  /** PUT multipart (`file`: an accepted image) → `AccountWithPermissions`: the photo becomes the avatar. */
  currentAccountAvatarPhoto: '/api/account/avatar/photo',
  /** POST `AvatarRegeneration` → `AccountWithPermissions`: the generated face of that seed (any photo is deleted). */
  currentAccountAvatarRegeneration: '/api/account/avatar/regeneration',
  /** GET → `AccountList` (`admin:accounts:read`). */
  accounts: '/api/accounts',
  /** PUT `PermissionsUpdate` → `AccountWithPermissions` (`admin:accounts:write`). */
  accountPermissions: '/api/accounts/:accountId/permissions',
  /**
   * GET → `EnrolledAppList` (`admin:apps:read`); POST `EnrollmentRequest` → `EnrolledApp`:
   * enrolls the app of a pasted manifest (`admin:apps:write`).
   */
  apps: '/api/apps',
  /** DELETE `?deleteFiles=` (`AppRevocationQuery`) → 204: revokes an app (`admin:apps:write`). */
  app: '/api/apps/:appId',
  /**
   * GET → the core's copy of the app's icon: public, embeddable by other origins, kept for long
   * with the `?v=` the core hands out (302 to the app's own while it has none).
   */
  appIcon: '/api/apps/:appId/icon',
  /**
   * POST → `EnrolledApp`: applies the app's pending update; DELETE → 204: declines it, the app
   * keeps what it had (`admin:apps:write`).
   */
  appPendingUpdate: '/api/apps/:appId/pending-update',
  /**
   * PUT `AppOrder` → 204 (`admin:apps:write`): the order of the apps, everywhere they are listed
   * (the app switcher included).
   */
  appOrder: '/api/apps/order',
  /**
   * GET → `EnrolledNativeClientList` (`admin:apps:read`); POST `NativeClientEnrollment` →
   * `EnrolledNativeClient`: enrolls a native client from its pasted manifest (`admin:apps:write`).
   */
  nativeClients: '/api/native-clients',
  /**
   * DELETE → 204: revokes a native client, its consents, grants and tokens (`admin:apps:write`):
   * every device it signed in signs in again, once it is enrolled again.
   */
  nativeClient: '/api/native-clients/:clientId',
  /** POST `EnrollmentRequest` → `EnrollmentReview`: what enrolling it would do (`admin:apps:write`). */
  enrollmentReviews: '/api/enrollment-reviews',
} as const;

/** Where `oidc-provider` sends a browser to sign in or consent; the server decides which. */
export const CORE_INTERACTION_PATHS = {
  /** GET: resolves the interaction, or redirects to the sign-in or the consent page. */
  interaction: '/interaction/:uid',
  /** GET → `ConsentRequest`. */
  consentRequest: '/interaction/:uid/consent',
  /** POST → `ConsentDecisionResult`: allows every permission asked. */
  consent: '/interaction/:uid/consent/allow',
  /** POST → `ConsentDecisionResult`: denies the app (`access_denied`). */
  denial: '/interaction/:uid/consent/deny',
} as const;

/** Core web page where an account allows an app (`:uid`: the interaction). */
export const CORE_CONSENT_PAGE_PATH = '/consent/:uid';

export const PASSWORD_MIN_LENGTH = 10;

/** Trimmed and lower-cased before validation, so the same address always matches. */
const emailAddress = z.string().trim().toLowerCase().pipe(z.email().max(254));

export const RegistrationInputSchema = z.object({
  email: emailAddress,
  name: z.string().trim().min(1).max(120),
  password: z.string().min(PASSWORD_MIN_LENGTH).max(256),
  /** The token of a sign-up invitation (`INVITATION_PARAM`): needed while sign-up is closed. */
  invitation: InvitationTokenSchema.optional(),
});

export type RegistrationInput = z.input<typeof RegistrationInputSchema>;

export const SignInInputSchema = z.object({
  email: emailAddress,
  password: z.string().min(1).max(256),
});

export type SignInInput = z.input<typeof SignInInputSchema>;

/** Self-service profile changes. At least one field. */
export const AccountUpdateSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    email: emailAddress.optional(),
  })
  .refine((update) => update.name !== undefined || update.email !== undefined, {
    message: 'Nothing to update.',
  });

export type AccountUpdate = z.input<typeof AccountUpdateSchema>;

export const PasswordChangeSchema = z.object({
  currentPassword: z.string().min(1).max(256),
  newPassword: z.string().min(PASSWORD_MIN_LENGTH).max(256),
});

export type PasswordChange = z.input<typeof PasswordChangeSchema>;

/** Deleting one's own account requires the password again. */
export const AccountDeletionSchema = z.object({
  password: z.string().min(1).max(256),
});

export type AccountDeletion = z.input<typeof AccountDeletionSchema>;

/** An account together with the permissions granted to it (in the current context). */
export const AccountWithPermissionsSchema = z.object({
  account: AccountSchema,
  permissions: z.array(PermissionSchema),
});

export type AccountWithPermissions = z.infer<typeof AccountWithPermissionsSchema>;

/** PATCH on the current account's preferences: what changes. */
export const AccountPreferencesUpdateSchema = AccountPreferencesSchema.partial();

export type AccountPreferencesUpdate = z.infer<typeof AccountPreferencesUpdateSchema>;

/** The signed-in account of the core web client and its preferences, `null` when signed out. */
export const CurrentAccountResponseSchema = z.object({
  current: AccountWithPermissionsSchema.nullable(),
  preferences: AccountPreferencesSchema.nullable(),
});

export type CurrentAccountResponse = z.infer<typeof CurrentAccountResponseSchema>;

export const AccountListSchema = z.object({
  accounts: z.array(AccountWithPermissionsSchema),
});

export type AccountList = z.infer<typeof AccountListSchema>;

/** The administration permissions an account holds after the update (all others are always held). */
export const PermissionsUpdateSchema = z.object({
  permissions: z.array(AdminPermissionSchema),
});

export type PermissionsUpdate = z.infer<typeof PermissionsUpdateSchema>;

/** What an app's manifest says it may do, as the core keeps it. */
export const AppCapabilitiesSchema = z.object({
  name: z.string(),
  description: z.string().nullable(),
  url: z.url(),
  /** As its manifest requests them: `*:<name>` stays as it is (see `expandPermissions`). */
  permissions: z.array(DeclarablePermissionSchema),
  /** The entity types it declares (uses or provides). */
  types: z.array(EntityTypeDefinitionSchema),
  provides: z.record(EntityTypeIdSchema, ProvidedTypeSchema),
  /** By type: the kinds it supports, their icons and templates. */
  kinds: z.record(EntityTypeIdSchema, z.array(SupportedKindSchema)),
  /** By type, then by action: the kinds it handles the action for. */
  handles: z.record(EntityTypeIdSchema, z.record(z.string(), z.array(z.string()))),
  /** Whether it shows in the app switcher. */
  listed: z.boolean(),
  /** By type it provides: the name and icon it shows as its provider (`ProviderPresentation`). */
  providers: z.record(EntityTypeIdSchema, ProviderPresentationSchema).default({}),
});

export type AppCapabilities = z.infer<typeof AppCapabilitiesSchema>;

export const EnrolledAppSchema = AppCapabilitiesSchema.extend({
  /** The app's manifest id, also its OAuth `client_id`. */
  id: AppIdSchema,
  /**
   * Absolute URL of its icon: the core's copy (`appIcon`), or the app's own
   * (`APP_PROTOCOL_PATHS.icon`) until the core has one.
   */
  iconUrl: z.url(),
  enrolledAt: z.iso.datetime(),
  /**
   * A manifest the app sent that widens its trust (more permissions, types or provided
   * operations, another URL): it applies once an administrator approves it.
   */
  pendingUpdate: AppCapabilitiesSchema.extend({ receivedAt: z.iso.datetime() }).nullable(),
});

export type EnrolledApp = z.infer<typeof EnrolledAppSchema>;

export const EnrolledAppListSchema = z.object({
  apps: z.array(EnrolledAppSchema),
});

export type EnrolledAppList = z.infer<typeof EnrolledAppListSchema>;

/** Every enrolled app, by id, in its new order. */
export const AppOrderSchema = z.object({
  appIds: z.array(AppIdSchema).max(1000),
});

export type AppOrder = z.infer<typeof AppOrderSchema>;

/** `DELETE CORE_API_PATHS.app` query: whether the app's files on the core storage go with it. */
export const AppRevocationQuerySchema = z.object({
  deleteFiles: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
});

export type AppRevocationQuery = z.input<typeof AppRevocationQuerySchema>;

export const ENROLLMENT_WARNING_CODES = [
  'insecure_transport',
  'replaces_enrolled_app',
  'sensitive_permissions',
  // The app lives on the core's origin (under `/apps/`): its pages can act as whoever is signed
  // in to the core, administrators included.
  'shares_core_origin',
  // It asks for permissions on every entity type (`*:read`): those of every app, enrolled now or
  // later.
  'any_type_permissions',
] as const;

export const EnrollmentWarningCodeSchema = z.enum(ENROLLMENT_WARNING_CODES);
export type EnrollmentWarningCode = z.infer<typeof EnrollmentWarningCodeSchema>;

/**
 * What an administrator enrolls: a pasted manifest, or the URL of an app whose manifest the core
 * reads itself (the app's unenrolled page links to the core with it, `ENROLL_PARAM`; the
 * marketplace does the same once an app it installed runs).
 */
export const EnrollmentRequestSchema = z.union([
  z.object({ manifest: AppManifestSchema }),
  z.object({ url: WebUrlSchema }),
]);

export type EnrollmentRequest = z.infer<typeof EnrollmentRequestSchema>;

/** The pasted manifest, checked against the app's live one, and what enrolling it would do. */
export const EnrollmentReviewSchema = z.object({
  manifest: AppManifestSchema,
  warnings: z.array(EnrollmentWarningCodeSchema),
});

export type EnrollmentReview = z.infer<typeof EnrollmentReviewSchema>;

/**
 * What the consent screen shows: an app asking an account for permissions. A native client
 * (`kind: 'native'`, an app installed on a device) has neither address nor icon.
 */
export const ConsentRequestSchema = z.object({
  app: z.discriminatedUnion('kind', [
    z.object({
      kind: z.literal('app'),
      id: AppIdSchema,
      name: z.string(),
      description: z.string().nullable(),
      url: z.url(),
      iconUrl: z.url(),
    }),
    z.object({
      kind: z.literal('native'),
      id: AppIdSchema,
      name: z.string(),
      description: z.string().nullable(),
    }),
  ]),
  account: AccountSchema,
  /** Everything the app receives once allowed. */
  permissions: z.array(DelegablePermissionSchema),
  /** Those the account never consented to for this app (all of them, the first time). */
  newPermissions: z.array(DelegablePermissionSchema),
  /** The types the app's type permissions belong to (their labels), as the core merged them. */
  types: z.array(EntityTypeDefinitionSchema),
  /** The types the app provides: their permissions also let it store the account's entities. */
  provides: z.array(EntityTypeIdSchema),
  /**
   * A native client's: the apps whose own API it calls (its manifest's `apps`), and what each
   * receives once allowed, beside the client itself. Allowing allows them too. Empty for an app.
   */
  apps: z.array(
    z.object({
      id: AppIdSchema,
      name: z.string(),
      description: z.string().nullable(),
      iconUrl: z.url(),
      permissions: z.array(DelegablePermissionSchema),
      /** Those the account never consented to for this app. */
      newPermissions: z.array(DelegablePermissionSchema),
    }),
  ),
});

export type ConsentRequest = z.infer<typeof ConsentRequestSchema>;

/** Where the browser goes on, once the account allowed or denied. */
export const ConsentDecisionResultSchema = z.object({
  redirectTo: z.url(),
});

export type ConsentDecisionResult = z.infer<typeof ConsentDecisionResultSchema>;
