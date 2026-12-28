import { AppIdSchema, DelegablePermissionSchema } from '@ismou-workspace/contracts';
import { z } from 'zod';

/* Native clients as a core enrolls them (the platform's `NATIVE_SESSION` is how they sign in to apps). */

/**
 * A redirect URI of a native client, exact. An app on a device: a private-use URI scheme, reverse
 * domain name of something its publisher controls, then a single-slash path (RFC 8252 §7.1):
 * `net.ismou.drive:/oauth`. A browser extension: the claimed HTTPS address its browser intercepts
 * for it (RFC 8252 §7.2), never a page of the web: Chromium's `https://<extension id>.chromiumapp.org/…`
 * (32 letters a to p), Firefox's `https://<SHA-1 of the add-on id>.extensions.allizom.org/…`.
 */
export const NativeRedirectUriSchema = z
  .string()
  .max(200)
  .regex(
    /^(?:[a-z][a-z0-9+-]*(\.[a-z0-9+-]+)+:\/(?!\/)|https:\/\/(?:[a-p]{32}\.chromiumapp\.org|[0-9a-f]{40}\.extensions\.allizom\.org)\/)[A-Za-z0-9._~/-]*$/,
    "Expected a private-use URI scheme (reverse domain name) and a single-slash path, or a browser extension's own address",
  );

const CHROMIUM_REDIRECT = /^https:\/\/([a-p]{32})\.chromiumapp\.org\//;
const FIREFOX_REDIRECT = /^https:\/\/[0-9a-f]{40}\.extensions\.allizom\.org\//;
const FIREFOX_EXTENSION_ORIGIN = /^moz-extension:\/\/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/**
 * Whether a request's `Origin` is the browser extension a redirect URI is the address of: a
 * browser extension calls the authorization server from its own origin. Chromium's names the
 * extension (`chrome-extension://<id>`). Firefox's is a UUID drawn at each install
 * (`moz-extension://<uuid>`), which no redirect URI can name: any of them.
 */
export function isBrowserExtensionOriginOf(redirectUri: string, origin: string): boolean {
  const chromium = CHROMIUM_REDIRECT.exec(redirectUri);
  if (chromium) return origin === `chrome-extension://${chromium[1]}`;
  return FIREFOX_REDIRECT.test(redirectUri) && FIREFOX_EXTENSION_ORIGIN.test(origin);
}

/** Everything a core needs to enroll a native client: an administrator pastes it into the core. */
export const NativeClientManifestSchema = z.strictObject({
  kind: z.literal('native'),
  /** Its OAuth `client_id`: one id for apps and native clients alike. */
  id: AppIdSchema,
  name: z.string().trim().min(1).max(60),
  description: z.string().trim().max(280).optional(),
  /**
   * The most it may ever ask an account for: core permissions and type permissions of types
   * the enrolled apps declare.
   */
  permissions: z.array(DelegablePermissionSchema).min(1),
  /**
   * The enrolled apps whose own API it calls, through native sessions (`NATIVE_SESSION`). The
   * account allows them what they ask for on the client's consent screen.
   */
  apps: z.array(AppIdSchema).max(16).optional(),
  /** Where the authorization server sends the browser back to the device. */
  redirectUris: z.array(NativeRedirectUriSchema).min(1).max(8),
});

export type NativeClientManifest = z.infer<typeof NativeClientManifestSchema>;

/** An enrolled native client, as administrators see it. */
export const EnrolledNativeClientSchema = z.object({
  id: AppIdSchema,
  name: z.string(),
  description: z.string().nullable(),
  permissions: z.array(DelegablePermissionSchema),
  redirectUris: z.array(NativeRedirectUriSchema),
  enrolledAt: z.iso.datetime(),
  /** Ismou's own apps (the Android apps), which every core enrolls: it can't be revoked. */
  builtIn: z.boolean(),
  /** Set once removed: it signs nobody in until enrolled again. */
  removedAt: z.iso.datetime().nullable(),
  /** How many devices are signed in with it. */
  devices: z.number().int().nonnegative(),
});

export type EnrolledNativeClient = z.infer<typeof EnrolledNativeClientSchema>;

export const EnrolledNativeClientListSchema = z.object({
  clients: z.array(EnrolledNativeClientSchema),
});

export type EnrolledNativeClientList = z.infer<typeof EnrolledNativeClientListSchema>;

/** `POST CORE_WEB_API_PATHS.nativeClients`: the pasted manifest. */
export const NativeClientEnrollmentSchema = z.object({
  manifest: NativeClientManifestSchema,
});

export type NativeClientEnrollment = z.infer<typeof NativeClientEnrollmentSchema>;
