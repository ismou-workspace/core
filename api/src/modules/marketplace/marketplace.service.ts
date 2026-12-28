import { randomBytes } from 'node:crypto';
import {
  APP_RUNTIME,
  AppIdSchema,
  type AppPackage,
  PLATFORM_VERSION,
  type PlatformCompatibility,
  platformCompatibility,
} from '@ismou-workspace/contracts';
import {
  AddressingProbeSchema,
  type AppRepository,
  type AppRepositoryInput,
  type CoreUpdateApp,
  type Installation,
  type InstallationState,
  InvalidRepositoryUrlError,
  installedAppUrl,
  MARKETPLACE_API_PATHS,
  repositoryFilesUrl,
  repositoryFileUrl,
  usesAppPorts,
} from '@ismou-workspace/core-contracts';
import type { InternalRoute, Logger } from '@ismou-workspace/server-kit';
import { HTTPException } from 'hono/http-exception';
import type { RecordActivity } from '../activity/activity-log.service';
import type { AppService } from '../apps/app.service';
import { REMOVAL_UNDO_MS, restorable } from '../apps/removal';
import type { BackupApp } from '../backups/backup-copy';
import { type AppBundleStore, InvalidBundleError } from './app-bundle.store';
import { type AppPackageGateway, AppPackageUnavailableError } from './app-package.gateway';
import { DEFAULT_APP_PORTS, type PortRange } from './app-ports';
import type { AppSupervisor } from './app-process.supervisor';
import type { AppRepositoryRecord, AppRepositoryRepository } from './app-repository.repository';
import type { InstallationRecord, InstallationRepository } from './installation.repository';

/**
 * Ids no app the core runs may take: cookies are named after their owner (`ismou_<owner>_…`),
 * and these are the core's own.
 */
const RESERVED_APP_IDS = new Set(['core', 'oidc']);
/** Where a request for an installed app goes. */
export interface AppRoute {
  appId: string;
  /** The app's own origin. */
  origin: string;
  path: string;
}

/** How long the check of subdomains waits for the core to answer itself. */
const PROBE_TIMEOUT_MS = 10_000;
/** Repositories change rarely: what they offer is read again after this long. */
const LISTING_TTL_MS = 5 * 60 * 1000;

type Listing = AppRepository['listing'];

/**
 * What the marketplace does for an app beyond running it: downloading, starting it until it is
 * enrolled, or why that failed.
 */
interface Job {
  state: Extract<InstallationState, 'installing' | 'starting' | 'failed' | 'waiting'>;
  error: string | null;
}

export interface MarketplaceServiceOptions {
  /** The core's public URL: each installed app has an origin of its own by it (A14). */
  coreUrl: string;
  /**
   * The platform version the core speaks (`PLATFORM_VERSION` by default): an app runs when
   * `platformCompatibility` says so.
   */
  platform?: string;
  /** Why apps can't be changed now (Ismou is being updated, or backed up). */
  blocked?: () => string | null;
  /** Where the apps the core runs reach it, on the loopback interface (`http://127.0.0.1:4000`). */
  coreInternalUrl: string;
  /** The ports apps take at an IP address, and the core's own, which none takes. */
  ports?: { range: PortRange; core: number };
  repositories: AppRepositoryRepository;
  installations: InstallationRepository;
  packages: Pick<AppPackageGateway, 'fetchPackage' | 'downloadBundle'>;
  /**
   * Where the apps' files are, and what runs their servers. Without them (tests of other
   * modules), nothing is installed.
   */
  runtime:
    | { bundles: AppBundleStore; supervisor: Pick<AppSupervisor, 'start' | 'stop' | 'status'> }
    | undefined;
  appService: Pick<AppService, 'find' | 'enroll' | 'revoke' | 'remove' | 'restore' | 'isRemoved'>;
  /**
   * Reaches the core from outside, through DNS and its TLS proxy: checks that subdomains of its
   * host reach it before an app is installed there.
   */
  publicFetch: typeof globalThis.fetch;
  /**
   * The repositories every core lists (`built-in-repositories.json`): added when missing, never
   * removed.
   */
  builtInRepositories: readonly string[];
  recordActivity: RecordActivity;
  logger: Logger;
  now?: () => number;
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Whether a package speaking a platform version runs on a core speaking `core`. */
const compatibilityWith = (appPackage: AppPackage, core: string): PlatformCompatibility =>
  platformCompatibility(appPackage.platform, core);

/**
 * The marketplace (docs/architecture/marketplace.md): the repositories administrators trust, and
 * the apps the core runs from them: downloaded, unpacked, started, enrolled.
 */
export function createMarketplaceService({
  coreUrl,
  platform = PLATFORM_VERSION,
  blocked = () => null,
  coreInternalUrl,
  ports = { range: DEFAULT_APP_PORTS, core: 0 },
  repositories,
  installations,
  packages,
  runtime,
  appService,
  publicFetch,
  builtInRepositories,
  recordActivity,
  logger,
  now = () => Date.now(),
}: MarketplaceServiceOptions) {
  const listings = new Map<string, { listing: Listing; readAt: number }>();
  const jobs = new Map<string, Job>();
  const supervisor = runtime?.supervisor;

  /** Where the core reads a repository's files: two addresses of the same files are one repository. */
  const filesUrlOf = (url: string) => {
    try {
      return repositoryFilesUrl(url);
    } catch {
      return url;
    }
  };
  const builtInFiles = builtInRepositories.map(filesUrlOf);
  const isBuiltIn = (repository: AppRepositoryRecord) =>
    builtInFiles.includes(filesUrlOf(repository.url));
  /** Ismou's own apps first, in their file's order; then the others, as they were added. */
  const listOrder = (repository: AppRepositoryRecord) => {
    const index = builtInFiles.indexOf(filesUrlOf(repository.url));
    return index === -1 ? builtInFiles.length : index;
  };

  /** Whether a package runs on this core. */
  const compatibilityOf = (appPackage: AppPackage) => compatibilityWith(appPackage, platform);

  /** Why a package doesn't run on this core, for administrators. */
  function incompatibilityReason(appPackage: AppPackage): string {
    const app = `${appPackage.name} ${appPackage.version}`;
    return compatibilityOf(appPackage) === 'core-outdated'
      ? `${app} needs the Ismou update: update Ismou first.`
      : `${app} is made for an older Ismou: its repository must publish a new release.`;
  }

  /** Why an installed app doesn't run, until the release of it that does comes. */
  const waitingReason = (appPackage: AppPackage) =>
    `${appPackage.name} ${appPackage.version} doesn’t run on this Ismou: the release of it that does installs as soon as its repository offers it.`;

  /** Refused while the core is being updated (it restarts every app) or backed up. */
  function checkCoreIdle() {
    const reason = blocked();
    if (reason) throw new HTTPException(409, { message: reason });
  }

  /**
   * Lists the built-in repositories an administrator didn't add already (by any address of the
   * same files): the ones they did add stay as they are, with the apps installed from them.
   */
  function addBuiltInRepositories() {
    const listed = new Set(repositories.list().map(({ url }) => filesUrlOf(url)));
    for (const url of builtInRepositories) {
      if (listed.has(filesUrlOf(url))) continue;
      repositories.create({ url, addedBy: null });
      listed.add(filesUrlOf(url));
    }
  }
  addBuiltInRepositories();

  const atPorts = usesAppPorts(coreUrl);
  const { first, last } = ports.range;
  const inRange = (port: number) => port >= first && port <= last && port !== ports.core;

  /** The lowest port of the range no installation holds. */
  function freePort(): number {
    const taken = new Set(installations.takenPorts());
    for (let port = first; port <= last; port += 1) {
      if (inRange(port) && !taken.has(port)) return port;
    }
    throw new HTTPException(409, {
      message: `No port is left for another app: widen APP_PORTS (${first}-${last}).`,
    });
  }

  /** The port of an installed app; given now if it has none in the range (it moved here). */
  function portFor(appId: string): number | null {
    if (!atPorts) return null;
    const record = installations.find(appId) ?? installations.findRemoved(appId);
    if (!record) return null;
    if (record.port !== null && inRange(record.port)) return record.port;
    const port = freePort();
    installations.setPort(appId, port);
    return port;
  }

  const appUrlOf = (appId: string) => installedAppUrl(coreUrl, appId, portFor(appId));
  /** Whether an app is enrolled at the address the core gives it. */
  const isEnrolledHere = (appId: string) => appService.find(appId)?.app.url === appUrlOf(appId);
  /** This core's answer to `addressingProbe`: whoever echoes it is this core. */
  const probe = randomBytes(16).toString('hex');

  /** Whether `url` reaches this core: it answers this core's probe there. */
  async function reachesCore(url: string): Promise<string | null> {
    try {
      const response = await publicFetch(`${url}${MARKETPLACE_API_PATHS.addressingProbe}`, {
        signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
        redirect: 'manual',
      });
      if (!response.ok) return `HTTP ${response.status}`;
      const parsed = AddressingProbeSchema.safeParse(await response.json().catch(() => null));
      return parsed.success && parsed.data.probe === probe ? null : 'another server answered';
    } catch (error) {
      return messageOf(error);
    }
  }

  /**
   * Refuses a subdomain that doesn't reach this core: each app needs a DNS record and a
   * certificate in the proxy, a wildcard or one by one.
   */
  async function checkSubdomain(appId: string) {
    const url = installedAppUrl(coreUrl, appId, null);
    const failure = await reachesCore(url);
    if (failure) {
      throw new HTTPException(400, {
        message: `Not reaching this Ismou: ${new URL(url).host} (${failure}). Give Ismou this address in your proxy, with its certificate (in Coolify: its domains), and a DNS record (or *.${new URL(coreUrl).hostname}): ${url}.`,
      });
    }
  }

  function requireRuntime() {
    if (!runtime) {
      throw new HTTPException(409, { message: 'This core does not run applications.' });
    }
    return runtime;
  }

  function getRepository(id: string): AppRepositoryRecord {
    const repository = repositories.find(id);
    if (!repository) throw new HTTPException(404, { message: 'Repository not found.' });
    return repository;
  }

  function getInstallation(appId: string): InstallationRecord {
    const installation = installations.find(appId);
    if (!installation) throw new HTTPException(404, { message: 'Installation not found.' });
    return installation;
  }

  /** Refused while the app is being installed: one change at a time. */
  function checkIdle(appId: string) {
    const state = jobs.get(appId)?.state;
    if (state === 'installing' || state === 'starting') {
      throw new HTTPException(409, { message: 'It is being installed: wait until it is done.' });
    }
  }

  async function readListing(repository: AppRepositoryRecord, fresh = false): Promise<Listing> {
    const cached = listings.get(repository.id);
    if (!fresh && cached && now() - cached.readAt < LISTING_TTL_MS) return cached.listing;
    let listing: Listing;
    try {
      const appPackage = await packages.fetchPackage(repository.url);
      listing =
        appPackage.runtime === APP_RUNTIME
          ? {
              status: 'available',
              package: appPackage,
              iconUrl: appPackage.icon ? repositoryFileUrl(repository.url, appPackage.icon) : null,
              compatibility: compatibilityOf(appPackage),
            }
          : {
              status: 'unavailable',
              reason: `${appPackage.name} ${appPackage.version} needs runtime ${appPackage.runtime}: this Ismou runs runtime ${APP_RUNTIME}.`,
            };
    } catch (error) {
      if (!(error instanceof AppPackageUnavailableError)) throw error;
      listing = { status: 'unavailable', reason: error.message };
    }
    listings.set(repository.id, { listing, readAt: now() });
    resumeWaiting(repository, listing);
    return listing;
  }

  /**
   * An installed app that doesn't run on this core gets the release of it that does as soon as
   * its repository offers one: no administrator, as it can't run otherwise (they chose it).
   */
  function resumeWaiting(repository: AppRepositoryRecord, listing: Listing) {
    if (listing.status !== 'available' || listing.compatibility !== 'compatible') return;
    const record = installations.list().find(({ repositoryId }) => repositoryId === repository.id);
    if (!record || jobs.get(record.appId)?.state !== 'waiting') return;
    if (listing.package.id !== record.appId) return;
    recordActivity({
      action: 'app:installed',
      accountId: null,
      appId: record.appId,
      details: {
        name: listing.package.name,
        version: listing.package.version,
        url: appUrlOf(record.appId),
      },
    });
    jobs.set(record.appId, { state: 'installing', error: null });
    void deploy(record, listing.package, repository.url, undefined);
  }

  /** Reads again the repositories of the apps waiting for a release (`resumeWaiting`). */
  async function checkWaiting() {
    for (const record of installations.list()) {
      if (jobs.get(record.appId)?.state !== 'waiting' || !record.repositoryId) continue;
      const repository = repositories.find(record.repositoryId);
      if (repository) await readListing(repository, true).catch(() => undefined);
    }
  }

  async function availablePackage(repository: AppRepositoryRecord): Promise<AppPackage> {
    const listing = await readListing(repository, true);
    if (listing.status !== 'available') throw new HTTPException(502, { message: listing.reason });
    if (listing.compatibility !== 'compatible') {
      throw new HTTPException(409, { message: incompatibilityReason(listing.package) });
    }
    return listing.package;
  }

  /** What the repository of an installed app offers beyond it, from what was read of it. */
  function updateOf(record: InstallationRecord): Installation['update'] {
    if (!record.repositoryId) return null;
    const listing = listings.get(record.repositoryId)?.listing;
    if (listing?.status !== 'available' || listing.package.id !== record.appId) return null;
    const offered = listing.package;
    if (offered.bundle.sha256 === record.package.bundle.sha256) return null;
    return {
      version: offered.version,
      platform: offered.platform,
      compatibility: listing.compatibility,
    };
  }

  const toRepository = async (
    repository: AppRepositoryRecord,
    fresh = false,
  ): Promise<AppRepository> => ({
    id: repository.id,
    url: repository.url,
    addedAt: repository.addedAt.toISOString(),
    builtIn: isBuiltIn(repository),
    listing: await readListing(repository, fresh),
  });

  function toInstallation(record: InstallationRecord): Installation {
    const url = appUrlOf(record.appId);
    const job = jobs.get(record.appId);
    const running = supervisor?.status(record.appId);
    return {
      appId: record.appId,
      repositoryId: record.repositoryId,
      name: record.package.name,
      version: record.package.version,
      platform: record.package.platform,
      update: updateOf(record),
      url,
      state: job?.state ?? running?.state ?? 'stopped',
      error: job?.error ?? running?.error ?? null,
      enrolled: appService.find(record.appId)?.app.url === url,
      installedAt: record.installedAt.toISOString(),
    };
  }

  /** Forgets an installation removed with its data kept: its bundle goes, its data stays. */
  async function purge(appId: string) {
    if (runtime) await runtime.bundles.remove(appId, false);
    installations.delete(appId);
  }

  /** Starts the version of the app that is unpacked. */
  async function startApp(appId: string, appPackage: AppPackage) {
    const { bundles, supervisor } = requireRuntime();
    const layout = await bundles.layout(appId, appPackage.bundle.sha256);
    await supervisor.start({
      appId,
      ...layout,
      publicUrl: appUrlOf(appId),
      env: {
        NODE_ENV: 'production',
        PUBLIC_URL: appUrlOf(appId),
        CORE_URL: coreUrl,
        CORE_INTERNAL_URL: coreInternalUrl,
      },
    });
  }

  /**
   * Runs a package in the background: its bundle downloaded and unpacked (unless it is already),
   * the running version stopped, the new one started, and the app enrolled by `enrollAs` unless
   * it is. A failure is the installation's state, shown to administrators.
   */
  async function deploy(
    record: InstallationRecord,
    appPackage: AppPackage,
    repositoryUrl: string | undefined,
    enrollAs: string | undefined,
  ) {
    const { appId } = record;
    const { sha256 } = appPackage.bundle;
    const { bundles } = requireRuntime();
    if (compatibilityOf(appPackage) !== 'compatible') {
      // It doesn't run on this core (updated past it): it waits for the release of it that
      // does, installed as soon as its repository offers it.
      jobs.set(appId, { state: 'waiting', error: waitingReason(appPackage) });
      const repository = record.repositoryId ? repositories.find(record.repositoryId) : undefined;
      if (repository) void readListing(repository, true).catch(() => undefined);
      return;
    }
    jobs.set(appId, { state: 'installing', error: null });
    try {
      if (!bundles.has(appId, sha256)) {
        if (!repositoryUrl) {
          throw new InvalidBundleError(
            'Its files are missing and its repository was removed: add it again.',
          );
        }
        const file = await bundles.downloadFile(appId);
        await packages.downloadBundle(repositoryUrl, appPackage, file);
        await bundles.unpack(appId, sha256, file);
      }
      if (appPackage !== record.package) installations.replacePackage(appId, appPackage);
    } catch (error) {
      if (!(error instanceof AppPackageUnavailableError || error instanceof InvalidBundleError)) {
        logger.error({ err: error, app: appId }, 'Unable to install an app');
      }
      jobs.set(appId, { state: 'failed', error: messageOf(error) });
      return;
    }
    jobs.set(appId, { state: 'starting', error: null });
    try {
      await startApp(appId, appPackage);
    } catch (error) {
      jobs.delete(appId);
      // A server that failed to start is `failed` already, saying why.
      if (supervisor?.status(appId)?.state !== 'failed') {
        jobs.set(appId, { state: 'failed', error: messageOf(error) });
      }
      return;
    }
    await bundles
      .prune(appId, sha256)
      .catch((error) => logger.warn({ err: error, app: appId }, 'Unable to remove old files'));
    if (enrollAs && !appService.find(appId)) {
      // Not enrolled (its types conflict...): it runs, and administrators enroll it by hand.
      await appService
        .enroll({ url: appUrlOf(appId) }, enrollAs)
        .catch((error) =>
          logger.warn({ err: error, app: appId }, 'Unable to enroll an installed app'),
        );
    }
    jobs.delete(appId);
  }

  return {
    async listRepositories(): Promise<AppRepository[]> {
      const ordered = repositories
        .list()
        .map((repository, added) => ({ repository, added }))
        .sort((a, b) => listOrder(a.repository) - listOrder(b.repository) || a.added - b.added)
        .map(({ repository }) => repository);
      return Promise.all(ordered.map((repository) => toRepository(repository)));
    },

    /** Adds a repository: the core will run what it publishes, so administrators trust it. */
    async addRepository(input: AppRepositoryInput, addedBy: string): Promise<AppRepository> {
      try {
        repositoryFilesUrl(input.url);
      } catch (error) {
        if (error instanceof InvalidRepositoryUrlError) {
          throw new HTTPException(400, { message: error.message });
        }
        throw error;
      }
      if (repositories.list().some(({ url }) => filesUrlOf(url) === filesUrlOf(input.url))) {
        throw new HTTPException(409, { message: 'This repository is listed already.' });
      }
      const repository = repositories.create({ url: input.url, addedBy });
      recordActivity({
        action: 'admin:repository-added',
        accountId: addedBy,
        details: { url: repository.url },
      });
      return toRepository(repository, true);
    },

    /** Removes a repository from the marketplace; the apps installed from it keep running. */
    removeRepository(id: string, removedBy: string) {
      const repository = getRepository(id);
      if (isBuiltIn(repository)) {
        throw new HTTPException(409, { message: 'Ismou lists this repository: it stays.' });
      }
      repositories.delete(id);
      listings.delete(id);
      recordActivity({
        action: 'admin:repository-removed',
        accountId: removedBy,
        details: { url: repository.url },
      });
    },

    /**
     * The installed apps, with the update their repository offers (read again every few minutes,
     * or now when `fresh`).
     */
    async listInstallations(fresh = false): Promise<Installation[]> {
      const records = installations.list();
      await Promise.all(
        records.map(async ({ appId, repositoryId }) => {
          const repository = repositoryId ? repositories.find(repositoryId) : undefined;
          // A waiting app's repository is read afresh: its release installs as soon as it's out.
          const reread = fresh || jobs.get(appId)?.state === 'waiting';
          if (repository) await readListing(repository, reread).catch(() => undefined);
        }),
      );
      return installations.list().map(toInstallation);
    },

    /**
     * The subdomains of installed apps that no longer reach this core (a DNS record or a proxy
     * domain gone): nobody can open them. None at an IP address.
     */
    async unreachableHosts(): Promise<string[]> {
      if (!runtime || atPorts) return [];
      const hosts = await Promise.all(
        installations.list().map(async ({ appId }) => {
          const url = installedAppUrl(coreUrl, appId, null);
          return (await reachesCore(url)) ? new URL(url).host : undefined;
        }),
      );
      return hosts.filter((host) => host !== undefined);
    },

    /** What a backup holds of the apps run here: their data, and the bundle of those installed. */
    async backupApps(): Promise<BackupApp[]> {
      if (!runtime) return [];
      const found = await runtime.bundles.appsWithData();
      return found.flatMap((appId) => {
        if (!AppIdSchema.safeParse(appId).success) return [];
        const installed = installations.find(appId);
        const kept = installed ?? installations.findRemoved(appId);
        return [
          {
            appId,
            name: kept?.package.name ?? appId,
            version: kept?.package.version ?? '0.0.0',
            bundle: installed ? runtime.bundles.bundleName(installed.package.bundle.sha256) : null,
          },
        ];
      });
    },

    /** What the data of an app the core runs takes on disk; zero for any other. */
    async dataBytes(appId: string): Promise<number> {
      return installations.find(appId) && runtime ? runtime.bundles.dataBytes(appId) : 0;
    },

    /** Installs a repository's app: downloaded, started and enrolled in the background. */
    async install(repositoryId: string, installedBy: string): Promise<Installation> {
      requireRuntime();
      checkCoreIdle();
      const repository = getRepository(repositoryId);
      const appPackage = await availablePackage(repository);
      if (RESERVED_APP_IDS.has(appPackage.id)) {
        throw new HTTPException(409, {
          message: `The id \`${appPackage.id}\` is the core's: ${appPackage.name} can't run here.`,
        });
      }
      if (installations.find(appPackage.id)) {
        throw new HTTPException(409, { message: `${appPackage.name} is installed already.` });
      }
      if (appService.find(appPackage.id)) {
        throw new HTTPException(409, {
          message: `An app with the id \`${appPackage.id}\` is enrolled already: revoke it first.`,
        });
      }
      if (!atPorts) await checkSubdomain(appPackage.id);
      const removed = installations.findRemoved(appPackage.id);
      if (removed) await purge(appPackage.id);
      // Back where it was: what people kept of it (bookmarks, phones) still leads there.
      const kept = removed?.port ?? null;
      const port = atPorts ? (kept !== null && inRange(kept) ? kept : freePort()) : null;
      const record = installations.create({
        appId: appPackage.id,
        repositoryId,
        package: appPackage,
        installedBy,
        port,
      });
      recordActivity({
        action: 'app:installed',
        accountId: installedBy,
        appId: record.appId,
        details: {
          name: appPackage.name,
          version: appPackage.version,
          url: appUrlOf(record.appId),
        },
      });
      void deploy(record, appPackage, repository.url, installedBy);
      return toInstallation(record);
    },

    /**
     * Runs the repository's current version of an installed app (its data stays), or starts
     * the installed one again (after a failure, or once its repository was removed).
     */
    async update(appId: string, updatedBy: string): Promise<Installation> {
      requireRuntime();
      checkCoreIdle();
      const record = getInstallation(appId);
      checkIdle(appId);
      const repository = record.repositoryId ? repositories.find(record.repositoryId) : undefined;
      let appPackage = record.package;
      if (repository) {
        appPackage = await availablePackage(repository);
        if (appPackage.id !== appId) {
          throw new HTTPException(409, { message: 'The repository now describes another app.' });
        }
      }
      if (appPackage.bundle.sha256 !== record.package.bundle.sha256) {
        recordActivity({
          action: 'app:installed',
          accountId: updatedBy,
          appId,
          details: {
            name: appPackage.name,
            version: appPackage.version,
            url: appUrlOf(appId),
          },
        });
      }
      jobs.set(appId, { state: 'installing', error: null });
      void deploy(record, appPackage, repository?.url, updatedBy);
      return toInstallation(record);
    },

    /**
     * Starts the installed version's server again, stopped first, never updating it (its files
     * downloaded again if they went).
     */
    async restart(appId: string, restartedBy: string): Promise<Installation> {
      requireRuntime();
      checkCoreIdle();
      const record = getInstallation(appId);
      checkIdle(appId);
      const repository = record.repositoryId ? repositories.find(record.repositoryId) : undefined;
      jobs.set(appId, { state: 'starting', error: null });
      void deploy(record, record.package, repository?.url, restartedBy);
      return toInstallation(record);
    },

    /**
     * Uninstalls an app: it is revoked if enrolled, its server stops, its files go. With
     * `deleteData` its data and its files on the core go at once; else `restore` can bring it
     * back for a while, its bundle kept.
     */
    async uninstall(appId: string, deleteData: boolean, uninstalledBy: string) {
      checkCoreIdle();
      const record = getInstallation(appId);
      checkIdle(appId);
      if (isEnrolledHere(appId)) {
        if (deleteData) appService.revoke(appId, uninstalledBy, true);
        else appService.remove(appId, uninstalledBy, { installation: true });
      }
      await runtime?.supervisor.stop(appId);
      if (deleteData) {
        if (runtime) await runtime.bundles.remove(appId, true);
        installations.delete(appId);
      } else {
        installations.setRemoved(appId, new Date(now()));
      }
      jobs.delete(appId);
      recordActivity({
        action: 'app:uninstalled',
        accountId: uninstalledBy,
        appId,
        details: { name: record.package.name, dataDeleted: deleteData },
      });
    },

    /** Brings back an app just removed or uninstalled, and starts it again if the core ran it. */
    restore(appId: string, restoredBy: string) {
      checkCoreIdle();
      const record = installations.findRemoved(appId);
      const enrolled = appService.isRemoved(appId);
      const runs = record !== undefined && restorable(record.removedAt, new Date(now()));
      if (!enrolled && !runs) {
        throw new HTTPException(409, { message: "It can't be brought back any more." });
      }
      if (enrolled) appService.restore(appId, restoredBy);
      if (!record || !runs) return;
      installations.setRemoved(appId, null);
      const repository = record.repositoryId ? repositories.find(record.repositoryId) : undefined;
      void deploy(record, record.package, repository?.url, undefined);
    },

    /** Forgets the installations removed too long ago to come back. */
    async purgeRemoved(at = new Date(now())) {
      const before = new Date(at.getTime() - REMOVAL_UNDO_MS);
      for (const appId of installations.listRemovedBefore(before)) await purge(appId);
    },

    /**
     * Starts every installed app (the core starts): in the background, each on its own. Those
     * that don't run on this core wait for their release, looked for every few minutes.
     */
    startInstalled() {
      if (!runtime) return;
      for (const record of installations.list()) {
        const repository = record.repositoryId ? repositories.find(record.repositoryId) : undefined;
        void deploy(record, record.package, repository?.url, undefined);
      }
      setInterval(() => void checkWaiting(), LISTING_TTL_MS).unref();
    },

    /** Whether apps are being installed, updated or started: the core isn't updated meanwhile. */
    busy(): boolean {
      return [...jobs.values()].some(({ state }) => state === 'installing' || state === 'starting');
    },

    /**
     * What a core speaking platform version `core` would do to the installed apps: those that
     * don't run on it as they are, with the release of each that does (which it installs once
     * it runs, `resumeWaiting`), or `null`: none yet.
     */
    async planFor(core: string): Promise<CoreUpdateApp[]> {
      const plan: CoreUpdateApp[] = [];
      for (const record of installations.list()) {
        if (compatibilityWith(record.package, core) === 'compatible') continue;
        const repository = record.repositoryId ? repositories.find(record.repositoryId) : undefined;
        const listing = repository
          ? await readListing(repository).catch(() => undefined)
          : undefined;
        const offered =
          listing?.status === 'available' &&
          listing.package.id === record.appId &&
          compatibilityWith(listing.package, core) === 'compatible'
            ? listing.package.version
            : null;
        plan.push({ appId: record.appId, name: record.package.name, updatesTo: offered });
      }
      return plan;
    },

    /** This core's answer to a probe, on whichever host reached it. */
    probe(): string {
      return probe;
    },

    /**
     * Which installed app a request is for, by the origin it came to: its subdomain, or at an IP
     * address the port it arrived on. `undefined` for the core's own, `missing` where no app is.
     */
    route(url: URL, localPort?: number): AppRoute | { missing: true } | undefined {
      let appId: string | undefined;
      if (atPorts) {
        if (localPort === undefined || !inRange(localPort)) return undefined;
        appId = installations.list().find(({ port }) => port === localPort)?.appId;
      } else {
        const coreHost = new URL(coreUrl).host;
        if (url.pathname === MARKETPLACE_API_PATHS.addressingProbe) return undefined;
        if (url.host === coreHost || !url.host.endsWith(`.${coreHost}`)) return undefined;
        appId = url.host.slice(0, -coreHost.length - 1);
        if (!installations.find(appId)) appId = undefined;
      }
      if (!appId) return { missing: true };
      return { appId, origin: appUrlOf(appId), path: `${url.pathname}${url.search}` };
    },

    /** Where an installed app's server answers now, on the loopback interface. */
    portOf(appId: string): number | undefined {
      const status = supervisor?.status(appId);
      return status?.state === 'running' ? status.port : undefined;
    },

    /** Where the core reaches installed apps directly (`createRoutedFetch`). */
    internalRoutes(): InternalRoute[] {
      return installations.list().flatMap(({ appId }) => {
        const port = supervisor?.status(appId)?.port;
        return port
          ? [
              {
                publicUrl: appUrlOf(appId),
                internalOrigin: `http://127.0.0.1:${port}`,
              },
            ]
          : [];
      });
    },
  };
}

export type MarketplaceService = ReturnType<typeof createMarketplaceService>;
