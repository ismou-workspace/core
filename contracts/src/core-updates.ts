import {
  AppIdSchema,
  LocaleSchema,
  Sha256Schema,
  VersionSchema,
  WebUrlSchema,
} from '@ismou-workspace/contracts';
import { z } from 'zod';

/*
 * Updates of the core (docs/architecture/core-updates.md of the SDK): the core's image starts a
 * launcher, which runs the core's latest version, the image's own or one downloaded into the
 * volume. An administrator updates the core from Admin › Apps: it downloads the release, the
 * launcher restarts it on the new version, and goes back to the previous one if that doesn't
 * start. The apps that don't run on the new version then update themselves to a release that
 * does, as soon as their repository offers one.
 */

/** The file the core's release repository describes its latest release in. */
export const CORE_RELEASE_FILE = 'ismou-release.json';

/** Where every core reads its releases: the core's GitHub repository (`repositoryFilesUrl`). */
export const CORE_RELEASES_REPOSITORY = 'https://github.com/ismou-workspace/core';

/**
 * What the core's image gives the versions of the core it runs, which their bundles count on:
 * Node 26, the native modules (`better-sqlite3`, `@node-rs/argon2`, `sharp`) and the launcher.
 * A release built for another runtime needs a new image: the core can't update itself to it.
 */
export const CORE_RUNTIME = 1;

/** By language, at most a dozen short lines. */
const HighlightsSchema = z.partialRecord(LocaleSchema, z.array(z.string().max(200)).max(12));

/**
 * The latest release of the core (`CORE_RELEASE_FILE`). Fields a core doesn't know are ignored:
 * a later release may add some without cutting older cores off.
 */
export const CoreReleaseSchema = z.object({
  version: VersionSchema,
  /** The platform version it speaks (`PLATFORM_VERSION`): which apps run on it. */
  platform: VersionSchema,
  /** The runtime the bundle was built for (`CORE_RUNTIME`). */
  runtime: z.number().int().positive(),
  /** What the release changes, for administrators. */
  notes: WebUrlSchema.optional(),
  /** What it changes, a few lines by language. */
  highlights: HighlightsSchema.optional(),
  /** A `.tar.gz` of the core's built files: `dist/server.mjs`, `drizzle/`, `web/`. */
  bundle: z.object({
    url: WebUrlSchema,
    /** The bundle is refused unless it has this hash. */
    sha256: Sha256Schema,
  }),
});

export type CoreRelease = z.infer<typeof CoreReleaseSchema>;

/**
 * Where an update of the core stands: none under way (`idle`), the release being downloaded,
 * unpacked (`installing`), or the core restarting on it.
 */
export const CORE_UPDATE_STATES = ['idle', 'downloading', 'installing', 'restarting'] as const;
export const CoreUpdateStateSchema = z.enum(CORE_UPDATE_STATES);
export type CoreUpdateState = z.infer<typeof CoreUpdateStateSchema>;

/**
 * An installed app that won't run on the release as it is: the release of it that does, which
 * the core installs right after updating itself (`updatesTo`), or `null`: none yet, the app
 * waits for one and installs it once its repository offers it.
 */
export const CoreUpdateAppSchema = z.object({
  appId: AppIdSchema,
  name: z.string(),
  updatesTo: z.string().nullable(),
});

export type CoreUpdateApp = z.infer<typeof CoreUpdateAppSchema>;

/** The core's version, the release it may update to, and the update under way. */
export const CoreStatusSchema = z.object({
  /** The version running. */
  version: z.string(),
  /**
   * Whether this core updates itself: it runs under the image's launcher. Otherwise (`pnpm
   * start`, another host) it is updated as it was installed.
   */
  updatable: z.boolean(),
  /** Why it can't, when it can't and the core knows. */
  reason: z.string().nullable(),
  release: z.discriminatedUnion('status', [
    z.object({ status: z.literal('up-to-date') }),
    z.object({
      status: z.literal('available'),
      version: z.string(),
      notes: z.string().nullable(),
      highlights: HighlightsSchema.optional(),
      /** The installed apps that don't run on it as they are; every other one keeps running. */
      apps: z.array(CoreUpdateAppSchema),
    }),
    /** It can't be read, or needs a new image (another runtime): why. */
    z.object({ status: z.literal('unavailable'), reason: z.string() }),
  ]),
  update: z.object({
    state: CoreUpdateStateSchema,
    /** The version being installed. */
    version: z.string().nullable(),
    /** Why the last attempt failed before restarting (a download, an unpacking). */
    error: z.string().nullable(),
  }),
  /** How the last restart on a new version went, as the launcher recorded it. */
  lastUpdate: z
    .object({
      from: z.string(),
      to: z.string(),
      /** `rolled-back`: the new version didn't start; the previous one runs again. */
      outcome: z.enum(['updated', 'rolled-back']),
      error: z.string().nullable(),
      at: z.iso.datetime(),
    })
    .nullable(),
});

export type CoreStatus = z.infer<typeof CoreStatusSchema>;

/** The core's updates (administrators of apps). */
export const CORE_UPDATE_API_PATHS = {
  /**
   * GET → `CoreStatus` (`admin:apps:read`; `?fresh=true` reads the release repository again);
   * POST → `CoreStatus` (`admin:apps:write`, 202): updates the core to the latest release,
   * refused (409) while apps are being installed or updated.
   */
  update: '/api/core/update',
} as const;

export const CoreStatusQuerySchema = z.object({ fresh: z.stringbool().default(false) });
