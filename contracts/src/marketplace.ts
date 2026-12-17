import {
  AppIdSchema,
  AppPackageSchema,
  PlatformCompatibilitySchema,
  WebUrlSchema,
} from '@ismou-workspace/contracts';
import { z } from 'zod';

/*
 * The marketplace's administration (docs/architecture/marketplace.md of the SDK): the app
 * repositories administrators trust, the apps the core runs from them, and how it addresses
 * them. What an app repository publishes (`AppPackageSchema`) is the platform's.
 */

/** Where the apps the core runs live, on its own host: `<core URL>/apps/<id>`. */
export const INSTALLED_APPS_PATH = '/apps';

/**
 * How the core addresses the apps it runs: under a path of its own origin (`path`, the default:
 * `https://ismou.example.com/apps/drive`), or each on a subdomain of its host (`subdomain`:
 * `https://drive.ismou.example.com`), which needs a wildcard DNS record and certificate.
 */
export const APP_ADDRESSING_MODES = ['path', 'subdomain'] as const;

export const AppAddressingModeSchema = z.enum(APP_ADDRESSING_MODES);

export type AppAddressingMode = z.infer<typeof AppAddressingModeSchema>;

/** The public URL of an app the core runs. */
export function installedAppUrl(
  coreUrl: string,
  appId: string,
  mode: AppAddressingMode = 'path',
): string {
  const core = new URL(coreUrl);
  return mode === 'subdomain'
    ? `${core.protocol}//${appId}.${core.host}`
    : `${core.origin}${INSTALLED_APPS_PATH}/${appId}`;
}

/** Whether apps can live on subdomains of the core's host: not of an IP address. */
export function supportsSubdomainApps(coreUrl: string): boolean {
  const { hostname } = new URL(coreUrl);
  return !/^[\d.]+$/.test(hostname) && !hostname.startsWith('[');
}

/** How the core addresses the apps it runs, with an example of each mode. */
export const AppAddressingSchema = z.object({
  mode: AppAddressingModeSchema,
  /** Where an app (`drive`) would live in each mode. */
  examples: z.object({ path: z.string(), subdomain: z.string().nullable() }),
});

export type AppAddressing = z.infer<typeof AppAddressingSchema>;

/** PUT of `MARKETPLACE_API_PATHS.addressing`. */
export const AppAddressingInputSchema = z.object({ mode: AppAddressingModeSchema });

export type AppAddressingInput = z.infer<typeof AppAddressingInputSchema>;

/** What the core answers at `MARKETPLACE_API_PATHS.addressingProbe`, on any host reaching it. */
export const AddressingProbeSchema = z.object({ probe: z.string() });

export type AddressingProbe = z.infer<typeof AddressingProbeSchema>;

export class InvalidRepositoryUrlError extends Error {
  override readonly name = 'InvalidRepositoryUrlError';
}

/**
 * Where a repository's files are read: a GitHub repository (`https://github.com/owner/repo`,
 * its default branch) or one of its folders (`…/tree/<ref>/<folder>`) is read from
 * `raw.githubusercontent.com`; any other http(s) URL is the folder holding the files itself.
 */
export function repositoryFilesUrl(repositoryUrl: string): string {
  let url: URL;
  try {
    url = new URL(repositoryUrl.trim());
  } catch {
    throw new InvalidRepositoryUrlError('The repository URL is not a valid URL.');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new InvalidRepositoryUrlError('The repository URL must use https.');
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new InvalidRepositoryUrlError('The repository URL must be a plain address.');
  }
  const segments = url.pathname.split('/').filter(Boolean);
  if (url.hostname === 'github.com') {
    const [owner, repository, tree, ref, ...folder] = segments;
    if (!owner || !repository || (tree !== undefined && (tree !== 'tree' || !ref))) {
      throw new InvalidRepositoryUrlError(
        'Expected https://github.com/<owner>/<repository>[/tree/<branch>/<folder>].',
      );
    }
    const name = repository.replace(/\.git$/, '');
    return `https://raw.githubusercontent.com/${[owner, name, ref ?? 'HEAD', ...folder].join('/')}/`;
  }
  return `${url.origin}/${segments.length ? `${segments.join('/')}/` : ''}`;
}

/** A file of the repository (a path from the package file's folder), or an absolute URL as is. */
export function repositoryFileUrl(repositoryUrl: string, path: string): string {
  return new URL(path, repositoryFilesUrl(repositoryUrl)).href;
}

export const AppRepositoryInputSchema = z.object({ url: WebUrlSchema });
export type AppRepositoryInput = z.input<typeof AppRepositoryInputSchema>;

/** A repository as the marketplace lists it, with what it offers now. */
export const AppRepositorySchema = z.object({
  id: z.string(),
  url: z.string(),
  addedAt: z.iso.datetime(),
  /** One of Ismou's own apps, which every core lists: it can't be removed. */
  builtIn: z.boolean(),
  /** Its app, or why it could not be read (or can't run here). */
  listing: z.discriminatedUnion('status', [
    z.object({
      status: z.literal('available'),
      package: AppPackageSchema,
      /** The icon, read from the repository. */
      iconUrl: z.string().nullable(),
      /** Whether it runs on this core: only a `compatible` package installs. */
      compatibility: PlatformCompatibilitySchema,
    }),
    z.object({ status: z.literal('unavailable'), reason: z.string() }),
  ]),
});

export type AppRepository = z.infer<typeof AppRepositorySchema>;

export const AppRepositoryListSchema = z.object({ repositories: z.array(AppRepositorySchema) });
export type AppRepositoryList = z.infer<typeof AppRepositoryListSchema>;

/**
 * Where an installed app stands: its bundle being downloaded (`installing`), its server starting
 * or answering, stopped (being updated, or uninstalled), failed (it can't be downloaded, or its
 * server keeps exiting), or waiting for a release that runs on this core (`waiting`: the core
 * installs it as soon as the app's repository offers it).
 */
export const INSTALLATION_STATES = [
  'installing',
  'starting',
  'running',
  'stopped',
  'failed',
  'waiting',
] as const;
export const InstallationStateSchema = z.enum(INSTALLATION_STATES);
export type InstallationState = z.infer<typeof InstallationStateSchema>;

/** An app the core runs. */
export const InstallationSchema = z.object({
  appId: AppIdSchema,
  repositoryId: z.string().nullable(),
  name: z.string(),
  version: z.string(),
  /** The platform version the installed version speaks (`AppPackage.platform`). */
  platform: z.string(),
  /**
   * The version its repository offers beyond the installed one, and whether it runs on this
   * core (`core-outdated`: once the core is updated); `null` when there is none.
   */
  update: z
    .object({
      version: z.string(),
      platform: z.string(),
      compatibility: PlatformCompatibilitySchema,
    })
    .nullable(),
  url: z.string(),
  state: InstallationStateSchema,
  /** Why it failed or waits, when it does. */
  error: z.string().nullable(),
  /** Whether the app is enrolled: the core enrolls it once it runs, unless revoked since. */
  enrolled: z.boolean(),
  installedAt: z.iso.datetime(),
});

export type Installation = z.infer<typeof InstallationSchema>;

export const InstallationListSchema = z.object({ installations: z.array(InstallationSchema) });
export type InstallationList = z.infer<typeof InstallationListSchema>;

/** GET `MARKETPLACE_API_PATHS.installations`: `fresh` reads every installed app's repository again. */
export const InstallationsQuerySchema = z.object({ fresh: z.stringbool().default(false) });
export type InstallationsQuery = z.input<typeof InstallationsQuerySchema>;

export const InstallationRequestSchema = z.object({ repositoryId: z.string().min(1) });
export type InstallationRequest = z.infer<typeof InstallationRequestSchema>;

export const UninstallQuerySchema = z.object({
  /** Also delete the app's data folder and its files on the core: nothing of it stays. */
  deleteData: z.stringbool().default(false),
});

/** The core's marketplace API (administrators). */
export const MARKETPLACE_API_PATHS = {
  /** GET → `AppRepositoryList`; POST `AppRepositoryInput` → `AppRepository`. */
  repositories: '/api/marketplace/repositories',
  /** DELETE → 204. */
  repository: '/api/marketplace/repositories/:repositoryId',
  /** GET → `InstallationList`; POST `InstallationRequest` → `Installation` (202). */
  installations: '/api/marketplace/installations',
  /**
   * PUT → `Installation` (202): runs the repository's current version, or starts the installed
   * one again; DELETE `?deleteData` → 204.
   */
  installation: '/api/marketplace/installations/:appId',
  /** POST → `Installation` (202): starts the installed version's server again, never updating it. */
  installationRestart: '/api/marketplace/installations/:appId/restart',
  /**
   * GET → `AppAddressing` (`admin:apps:read`); PUT `AppAddressingInput` → `AppAddressing`
   * (`admin:apps:write`): the core checks that subdomains of its host reach it, then moves
   * every app it runs to its new address.
   */
  addressing: '/api/marketplace/addressing',
  /**
   * GET → `AddressingProbe`, public: the core's proof that a request for a subdomain of its
   * host reached it (DNS record, certificate and proxy in place).
   */
  addressingProbe: '/api/marketplace/addressing/probe',
} as const;
