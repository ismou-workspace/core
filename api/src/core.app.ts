import { randomBytes } from 'node:crypto';
import { dirname, join } from 'node:path';
import type { HttpBindings } from '@hono/node-server';
import { createSettingsHandler } from '@ismou-workspace/app-server';
import {
  CHANGE_EVENTS,
  CORE_ACTIVITY_PATHS,
  CORE_CHANGE_PATHS,
  CORE_PROTOCOL_PATHS,
  CORE_STORAGE_PATHS,
  coreIssuerUrl,
  ENTITY_GRANT,
  NATIVE_SESSION,
} from '@ismou-workspace/contracts';
import {
  CORE_BRAND_ICON_PATHS,
  CORE_PAGE_PATHS,
  CORE_WEB_API_PATHS,
  repositoryFilesUrl,
} from '@ismou-workspace/core-contracts';
import {
  createApiApp,
  createRoutedFetch,
  createSecretBox,
  createSilentLogger,
  type Logger,
} from '@ismou-workspace/server-kit';
import { normalizeImage } from '@ismou-workspace/server-kit/images';
import { type Context, Hono } from 'hono';
import { BUILT_INS, type BuiltIns } from './built-ins';
import type { CoreConfig } from './core.config';
import type { CoreDatabase } from './database/core-database';
import { createAccountRepository } from './modules/accounts/account.repository';
import { createAccountRoutes } from './modules/accounts/account.routes';
import { createAccountService, holdsPermission } from './modules/accounts/account.service';
import { createAvatarImages } from './modules/accounts/avatar-images';
import { createCurrentAccountRoutes } from './modules/accounts/current-account.routes';
import { createDisplayRoutes } from './modules/accounts/display.routes';
import { createPasswordAttempts, retryAfterHeader } from './modules/accounts/password-attempts';
import { createActivityRoutes } from './modules/activity/activity.routes';
import { createActivityEventRepository } from './modules/activity/activity-event.repository';
import { createActivityLog } from './modules/activity/activity-log.service';
import { createAccountDeletionNoticeRepository } from './modules/apps/account-deletion-notice.repository';
import { createAccountDeletionNotifier } from './modules/apps/account-deletion-notifier.service';
import { createAccountUpdateNotifier } from './modules/apps/account-update-notifier.service';
import { createAppGateway } from './modules/apps/app.gateway';
import { createAppRepository } from './modules/apps/app.repository';
import { createAppRoutes } from './modules/apps/app.routes';
import { createAppService } from './modules/apps/app.service';
import { createAppIconRepository } from './modules/apps/app-icon.repository';
import { createAppIconRoutes } from './modules/apps/app-icon.routes';
import { createAppIconService } from './modules/apps/app-icon.service';
import { scheduleRemovalPurge } from './modules/apps/removal';
import { createRequireApp } from './modules/apps/require-app.middleware';
import { createSecurityEventService } from './modules/apps/security-event.service';
import { type ArtemisOptions, createArtemis } from './modules/artemis/artemis';
import { ARTEMIS_APP_ID } from './modules/artemis/platform';
import { createArtemisEntityApi } from './modules/artemis-host/artemis-entity-api';
import { createArtemisGuards } from './modules/artemis-host/artemis-guards';
import { createArtemisScope } from './modules/artemis-host/artemis-scope';
import { createArtemisSessionRoutes } from './modules/artemis-host/artemis-session.routes';
import { createArtemisStorage } from './modules/artemis-host/artemis-storage';
import { type BackupRunner, runInWorker } from './modules/backups/backup.runner';
import { createBackupService } from './modules/backups/backup.service';
import { type CoreStream, createChangeRoutes } from './modules/changes/change.routes';
import { createChangeHub } from './modules/changes/change-hub.service';
import { createChangeReportService } from './modules/changes/change-report.service';
import { createAppConsentRepository } from './modules/consents/app-consent.repository';
import { createCoreUpdateRoutes } from './modules/core-update/core-update.routes';
import { createCoreUpdateService } from './modules/core-update/core-update.service';
import type { UpdateMessage } from './modules/core-update/launcher.protocol';
import {
  type BuiltInAccountData,
  createAccountDataGateway,
} from './modules/data/account-data.gateway';
import { createExportRoutes } from './modules/data/export.routes';
import { createExportService } from './modules/data/export.service';
import { createTrashService } from './modules/data/trash.service';
import { createUsageRoutes } from './modules/data/usage.routes';
import { createUsageService } from './modules/data/usage.service';
import { createDirectoryRoutes } from './modules/directory/directory.routes';
import { createEntityRoutes } from './modules/entities/entity.routes';
import { createEntityService } from './modules/entities/entity.service';
import { createEntityAccessService } from './modules/entities/entity-access.service';
import { createEntityActionService } from './modules/entities/entity-action.service';
import {
  createEntityGrantService,
  ENTITY_GRANT_PARAMETERS,
} from './modules/entities/entity-grant.service';
import { createEntityShareRepository } from './modules/entities/entity-share.repository';
import { createEntitySharingService } from './modules/entities/entity-sharing.service';
import { createEntityToolService } from './modules/entities/entity-tool.service';
import { createProviderGateway } from './modules/entities/provider.gateway';
import { createEntityTypeRoutes } from './modules/entity-types/entity-type.routes';
import { createEntityTypeService } from './modules/entity-types/entity-type.service';
import { BRAND_ICONS_PREFIX, createBrandRoutes } from './modules/launcher/brand.routes';
import { createCommandRoutes } from './modules/launcher/command.routes';
import { createCommandService } from './modules/launcher/command.service';
import { createLauncherRoutes } from './modules/launcher/launcher.routes';
import { createLauncherService } from './modules/launcher/launcher.service';
import { createOpenRoutes } from './modules/launcher/open.routes';
import { createAppBundleStore } from './modules/marketplace/app-bundle.store';
import { createAppPackageGateway } from './modules/marketplace/app-package.gateway';
import { DEFAULT_APP_PORTS } from './modules/marketplace/app-ports';
import type { AppSupervisor } from './modules/marketplace/app-process.supervisor';
import { createAppRepositoryRepository } from './modules/marketplace/app-repository.repository';
import { createInstallationRepository } from './modules/marketplace/installation.repository';
import { createInstalledAppProxy } from './modules/marketplace/installed-app.proxy';
import { createInstalledAppUpgrade } from './modules/marketplace/installed-app.upgrade';
import { createMarketplaceRoutes } from './modules/marketplace/marketplace.routes';
import { createMarketplaceService } from './modules/marketplace/marketplace.service';
import { createNativeClientRepository } from './modules/native-clients/native-client.repository';
import { createNativeClientService } from './modules/native-clients/native-client.service';
import { createNativeSessionRepository } from './modules/native-clients/native-session.repository';
import {
  createNativeSessionService,
  NATIVE_SESSION_PARAMETERS,
  type NativeSessionService,
} from './modules/native-clients/native-session.service';
import { createNotificationRepository } from './modules/notifications/notification.repository';
import { createNotificationRoutes } from './modules/notifications/notification.routes';
import { createNotificationService } from './modules/notifications/notification.service';
import { createPushGateway, type PushFetch } from './modules/notifications/push.gateway';
import { createPushSubscriptionRepository } from './modules/notifications/push-subscription.repository';
import { createAccessTokenService } from './modules/oidc/access-token.service';
import { createInteractionService } from './modules/oidc/interaction.service';
import { coreApiResource, createOidcProvider } from './modules/oidc/oidc.provider';
import { createOidcRoutes } from './modules/oidc/oidc.routes';
import { createOidcRecordRepository } from './modules/oidc/oidc-record.repository';
import { createOidcSecretRepository } from './modules/oidc/oidc-secret.repository';
import { createTokenSigner } from './modules/oidc/token-signer.service';
import { createPasswordResetRepository } from './modules/password-resets/password-reset.repository';
import { createPasswordResetRoutes } from './modules/password-resets/password-reset.routes';
import { createPasswordResetService } from './modules/password-resets/password-reset.service';
import { createSearchRoutes } from './modules/search/search.routes';
import { createSearchService } from './modules/search/search.service';
import { createBrowserSessionRepository } from './modules/sessions/browser-session.repository';
import { createBrowserSessionRoutes } from './modules/sessions/browser-session.routes';
import { createBrowserSessionService } from './modules/sessions/browser-session.service';
import { createCoreCookies } from './modules/sessions/core.cookies';
import { createDeviceService } from './modules/sessions/device.service';
import { createNativeDeviceRepository } from './modules/sessions/native-device.repository';
import { createRequireAccount } from './modules/sessions/require-account.middleware';
import { createRequirePermissions } from './modules/sessions/require-permissions.middleware';
import { createAppFields } from './modules/settings/app-fields';
import { createCoreSettings } from './modules/settings/core-settings';
import { createInstanceSettingRepository } from './modules/settings/instance-setting.repository';
import { createSettingsGateway } from './modules/settings/settings.gateway';
import { createSettingsRoutes } from './modules/settings/settings.routes';
import { createSettingsService } from './modules/settings/settings.service';
import { createInvitationRepository } from './modules/sign-up/invitation.repository';
import { createSignUpRoutes } from './modules/sign-up/sign-up.routes';
import { createSignUpService } from './modules/sign-up/sign-up.service';
import { createStorageRoutes, PUBLIC_FILES_PREFIX } from './modules/storage/storage.routes';
import { CORE_FILE_OWNER, createStorageService } from './modules/storage/storage.service';
import { createStoredFileRepository } from './modules/storage/stored-file.repository';

/** A stream of the core's own pages ends after this long: they open another. */
const CORE_STREAM_MS = 60 * 60 * 1000;

/** Artemis as the activity log shows it, among the apps. */
const ARTEMIS_ACTIVITY_APP = (coreUrl: string) => ({
  id: ARTEMIS_APP_ID,
  name: 'Artemis',
  iconUrl: new URL(CORE_BRAND_ICON_PATHS.artemis, coreUrl).href,
});

/**
 * What the core's own pages may run, post and frame: their build's scripts and the dictation's
 * audio worklet (a `blob:`); forms to the core only; and the pages of the apps (a settings page
 * framed, a preview). Artemis shows what models, the web and apps wrote on the origin of
 * Settings: nothing written into a page runs there.
 */
const pagePolicy = (appOrigins: readonly string[], imageOrigins: readonly string[]) =>
  [
    "script-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    ["frame-src 'self' blob:", ...appOrigins].join(' '),
    ["img-src 'self' data: blob:", ...new Set([...appOrigins, ...imageOrigins])].join(' '),
  ].join('; ');

/** The pages `oidc-provider` writes post their own forms by script: left as they are. */
function restrictPage(
  response: Response,
  path: string,
  appOrigins: () => string[],
  imageOrigins: () => string[],
): Response {
  const html = response.headers.get('content-type')?.startsWith('text/html');
  const authorization =
    path.startsWith(`${CORE_PROTOCOL_PATHS.oidcIssuer}/`) || path.startsWith(INTERACTION_PREFIX);
  if (!html || authorization) return response;
  const policy = response.headers.get('content-security-policy');
  const added = pagePolicy(appOrigins(), imageOrigins());
  response.headers.set('content-security-policy', policy ? `${policy}; ${added}` : added);
  return response;
}

/** Where `oidc-provider` sends browsers to sign in or consent: served by the API, not the SPA. */
const INTERACTION_PREFIX = '/interaction/';

export interface CoreAppOptions {
  database: CoreDatabase;
  config: CoreConfig;
  /** Logs every request and unexpected errors. Without one (tests), nothing is logged. */
  logger?: Logger;
  /**
   * Runs the background jobs (the server; tests run them explicitly): purging expired activity
   * events daily, retrying the account deletion notices apps missed, starting the installed apps.
   */
  runBackgroundJobs?: boolean;
  /** Used to reach apps; injected in tests. */
  fetch?: typeof globalThis.fetch;
  /**
   * Used to read app repositories, and to check that subdomains of the core reach it: on the
   * public Internet; injected in tests.
   */
  repositoryFetch?: typeof globalThis.fetch;
  /**
   * Runs the servers of installed apps (`config.apps` says where their files are). Without one,
   * the marketplace installs nothing.
   */
  supervisor?: Pick<AppSupervisor, 'start' | 'stop' | 'status'>;
  /** Ismou's own apps, offered without an administrator; tests start without them. */
  builtIns?: BuiltIns;
  /**
   * The launcher restarting the core on a new version: its IPC channel when it started the core
   * (`config.updates.launcher`); injected in tests.
   */
  launcher?: { send: (message: UpdateMessage) => void };
  /**
   * The core's key (`loadSecretKey`): it seals the secrets of the database and of backups; by
   * default one kept in memory, for tests.
   */
  key?: Uint8Array;
  /** Copies a backup (tests: in this thread). */
  backupRunner?: BackupRunner;
  /** Stops the core, for its launcher to start it again on a restored backup. */
  restart?: () => void;
  /** Artemis's outbound HTTP to its services and the web (tests). */
  artemisFetch?: Pick<
    ArtemisOptions,
    | 'meliousFetch'
    | 'mistralFetch'
    | 'braveFetch'
    | 'exaFetch'
    | 'typesafeFetch'
    | 'openaiFetch'
    | 'anthropicFetch'
    | 'dormiceFetch'
    | 'webFetch'
  >;
  /** Outbound HTTP to browsers' push services (tests). */
  pushFetch?: PushFetch;
  /** The data parts of the core keep for accounts (Artemis's). */
  accountData?: readonly BuiltInAccountData[];
}

/** Composition root of the core: wires repositories, services and routes. */
export function createCoreApp({
  database,
  config,
  logger,
  runBackgroundJobs = false,
  fetch: outboundFetch = globalThis.fetch,
  repositoryFetch = globalThis.fetch,
  supervisor,
  builtIns = BUILT_INS,
  launcher = config.updates?.launcher
    ? { send: (message: UpdateMessage) => process.send?.(message) }
    : undefined,
  key = randomBytes(32),
  backupRunner = runInWorker,
  restart = () => process.kill(process.pid, 'SIGTERM'),
  artemisFetch,
  pushFetch,
  accountData,
}: CoreAppOptions) {
  const secrets = createSecretBox(key);
  const { publicUrl, webRoot } = config;
  // The apps the core runs are reached on the loopback interface, where they listen; every
  // other app at its URL.
  const fetch = createRoutedFetch({
    routes: () => marketplaceService.internalRoutes(),
    fetch: outboundFetch,
  });
  const issuer = coreIssuerUrl(publicUrl);
  const cookies = createCoreCookies({ secure: new URL(publicUrl).protocol === 'https:' });
  const oidcRecords = createOidcRecordRepository(database);
  const oidcSecrets = createOidcSecretRepository(database, secrets);
  const signer = createTokenSigner({ issuer, secrets: oidcSecrets });
  const accounts = createAccountRepository(database, { coreUrl: publicUrl });
  const apps = createAppRepository(database, { coreUrl: publicUrl });
  const appIcons = createAppIconRepository(database);
  const appGateway = createAppGateway({ fetch });
  const securityEvents = createSecurityEventService({ signer, appGateway });
  const failureLogger = logger ?? createSilentLogger();
  const appIconService = createAppIconService({
    icons: appIcons,
    appGateway,
    logger: failureLogger,
  });

  const activityLog = createActivityLog({
    events: createActivityEventRepository(database),
    findAccounts: accounts.listByIds,
    listApps: () => [ARTEMIS_ACTIVITY_APP(publicUrl), ...apps.list().map(({ app }) => app)],
    logger: failureLogger,
  });
  const accountDeletionNotifier = createAccountDeletionNotifier({
    apps,
    notices: createAccountDeletionNoticeRepository(database),
    securityEvents,
    // Artemis is made below: no account is deleted before a request comes.
    builtIn: { [ARTEMIS_APP_ID]: (accountId) => artemis.forgetAccount(accountId) },
    logger: failureLogger,
  });
  const accountUpdateNotifier = createAccountUpdateNotifier({
    apps,
    securityEvents,
    logger: failureLogger,
  });
  if (runBackgroundJobs) activityLog.scheduleRetention();
  const recordActivity = activityLog.record;
  // Live updates: the pages' streams, each checked against its token while open.
  const changeHub = createChangeHub({ logger: failureLogger });
  /**
   * Ends the native sessions bound to the grants the core revokes, once the authorization server
   * exists: the built-in native clients enroll before it. A session whose native grant went then
   * ends at its app's next refresh (`NativeSessionService.hasEnded`).
   */
  let nativeSessions: NativeSessionService | undefined;

  const browserSessionRecords = createBrowserSessionRepository(database);
  const nativeDevices = createNativeDeviceRepository(database);
  const browserSessions = createBrowserSessionService({
    sessions: browserSessionRecords,
    recordActivity,
  });
  const storageService = createStorageService({
    files: createStoredFileRepository(database),
    coreUrl: publicUrl,
    recordActivity,
  });
  const instanceSettings = createInstanceSettingRepository(database);
  const signUpService = createSignUpService({
    settings: instanceSettings,
    invitations: createInvitationRepository(database),
    countAccounts: accounts.count,
    coreUrl: publicUrl,
    recordActivity,
  });
  const accountService = createAccountService({
    accounts,
    admitRegistration: signUpService.admit,
    passwordHashing: config.passwordHashing,
    recordActivity,
    // The native sessions of the account end with its grants: their apps are told.
    revokeGrants: (accountId) => {
      nativeSessions?.endOfAccount(accountId);
      oidcRecords.deleteByAccountId(accountId);
      changeHub.closeAccount(accountId);
    },
    endOtherDevices: (accountId, keptToken) => devices.endOthers(accountId, keptToken),
    passwordAttempts: createPasswordAttempts(),
    // Account avatars are public files owned by the core itself.
    avatarFiles: {
      store: async (picture) =>
        (await storageService.upload(CORE_FILE_OWNER, 'public', await normalizeImage(picture))).id,
      discard: (fileId) => storageService.discard(CORE_FILE_OWNER, fileId),
    },
    notifyAppsOfDeletion: accountDeletionNotifier.notify,
    forgetShares: (accountId) => {
      for (const share of entityShares.deleteForAccount(accountId)) {
        changeReports.shareChanged(share.entity, share.accountId);
      }
    },
    notifyAppsOfUpdate: (accountId) => {
      accountUpdateNotifier.notify(accountId);
      changeReports.accountChanged(accountId);
    },
  });
  const consents = createAppConsentRepository(database);
  const nativeClientRecords = createNativeClientRepository(database);
  const nativeClientService = createNativeClientService({
    clients: nativeClientRecords,
    apps,
    // The native sessions bound to its grants end with them: their apps are told.
    revokeClient: (clientId) => {
      nativeSessions?.endOfClient(clientId);
      oidcRecords.deleteByClientId(clientId);
      nativeDevices.deleteByClient(clientId);
    },
    countDevices: nativeDevices.countByClient,
    consents,
    recordActivity,
    builtIns: builtIns.nativeClients,
    logger: failureLogger,
  });
  const appService = createAppService({
    coreUrl: publicUrl,
    apps,
    appGateway,
    securityEvents,
    // Its native sessions' grants go with its others.
    revokeClient: (appId) => {
      nativeSessions?.forgetApp(appId);
      oidcRecords.deleteByClientId(appId);
      changeHub.closeApp(appId);
    },
    appsChanged: () => changeReports.appsChanged(),
    isNativeClient: (clientId) => nativeClientRecords.findAny(clientId) !== undefined,
    consents,
    deleteAppFiles: storageService.deleteAllOf,
    refreshIcon: appIconService.refresh,
    recordActivity,
    logger: failureLogger,
  });
  const installations = createInstallationRepository(database);
  const appRepositories = createAppRepositoryRepository(database);
  /** Where the store's icons of apps not installed come from. */
  const repositoryOrigins = () =>
    [...builtIns.repositories, ...appRepositories.list().map(({ url }) => url)].map(
      (url) => new URL(repositoryFilesUrl(url)).origin,
    );
  const marketplaceService = createMarketplaceService({
    coreUrl: publicUrl,
    // Apps wait while the core is being updated (it restarts them all) or copied.
    blocked: () => {
      if (coreUpdateService?.updating()) return 'Ismou is being updated: wait until it is back.';
      return backups.busy() ? 'Ismou is being backed up: wait until it is done.' : null;
    },
    coreInternalUrl: `http://127.0.0.1:${config.port}`,
    ports: { range: config.apps?.ports ?? DEFAULT_APP_PORTS, core: config.port },
    repositories: appRepositories,
    installations,
    packages: createAppPackageGateway({ fetch: repositoryFetch }),
    runtime:
      config.apps && supervisor
        ? {
            bundles: createAppBundleStore({
              appsFolder: config.apps.folder,
              runtimeModules: config.apps.runtimeModules,
            }),
            supervisor,
          }
        : undefined,
    appService,
    publicFetch: repositoryFetch,
    builtInRepositories: builtIns.repositories,
    recordActivity,
    logger: failureLogger,
  });
  const coreUpdateService =
    config.updates && config.apps
      ? createCoreUpdateService({
          version: config.version,
          home: config.updates.home,
          releasesUrl: config.updates.releasesUrl,
          runtimeModules: config.apps.runtimeModules,
          fetch: repositoryFetch,
          launcher,
          apps: marketplaceService,
          blocked: () => (backups.busy() ? 'A backup or a restore is running.' : null),
          recordActivity,
          logger: failureLogger,
        })
      : undefined;
  const requirePermissions = createRequirePermissions({ cookies, browserSessions, accountService });
  const entityTypeService = createEntityTypeService({ appService, appGateway });
  const provider = createOidcProvider({
    issuer,
    coreUrl: publicUrl,
    records: oidcRecords,
    secrets: oidcSecrets,
    signer,
    accountService,
    appService,
    nativeClients: nativeClientService,
    entityTypes: entityTypeService,
    browserSessions,
    cookies,
    fetch,
    nativeSessionEnded: (grantId) => nativeSessionService.hasEnded(grantId),
  });
  const accessTokens = createAccessTokenService({ provider, consents });
  const requireApp = createRequireApp({ appService, accessTokens });
  const requireAccount = createRequireAccount({
    cookies,
    browserSessions,
    accessTokens,
    accountService,
  });
  const apiResource = coreApiResource(publicUrl);
  const interactionService = createInteractionService({
    provider,
    apiResource,
    accountService,
    appService,
    nativeClients: nativeClientService,
    entityTypes: entityTypeService,
    consents,
    devices: nativeDevices,
    recordActivity,
  });
  const launcherService = createLauncherService({
    coreUrl: publicUrl,
    version: config.version,
    appService,
    consents,
  });
  const entityShares = createEntityShareRepository(database);
  const changeReports = createChangeReportService({
    hub: changeHub,
    entityTypes: entityTypeService,
    consents,
    shares: entityShares,
  });
  const entityAccess = createEntityAccessService({
    appService,
    consents,
    shares: entityShares,
    shareChanged: changeReports.shareChanged,
    signer,
    logger: failureLogger,
  });
  const providerGateway = createProviderGateway({ fetch });
  const entityService = createEntityService({
    entityTypes: entityTypeService,
    access: entityAccess,
    shares: entityShares,
    gateway: providerGateway,
    logger: failureLogger,
  });
  const entityGrants = createEntityGrantService({
    provider,
    apiResource,
    entityTypes: entityTypeService,
    access: entityAccess,
    isNativeClient: (clientId) => nativeClientService.find(clientId) !== undefined,
  });
  const nativeSessionService = createNativeSessionService({
    provider,
    apiResource,
    sessions: createNativeSessionRepository(database),
    records: oidcRecords,
    nativeClients: nativeClientService,
    appService,
    accountService,
    consents,
    entityTypes: entityTypeService,
    logger: failureLogger,
  });
  // A native client's grant revoked (its refresh token revoked or replayed) ends its sessions.
  nativeSessions = nativeSessionService;
  provider.on('grant.revoked', (_context, grantId: string) =>
    nativeSessionService.revoked(grantId),
  );
  const devices = createDeviceService({
    provider,
    sessions: browserSessionRecords,
    browserSessions,
    nativeDevices,
    nativeSessions: nativeSessionService,
    records: oidcRecords,
    recordActivity,
    logger: failureLogger,
  });
  const passwordResets = createPasswordResetService({
    resets: createPasswordResetRepository(database),
    accountService,
    devices,
    browserSessions,
    transaction: (run) => database.transaction(run),
    coreUrl: publicUrl,
    recordActivity,
  });
  const accountDataGateway = createAccountDataGateway({
    fetch,
    signer,
    appService,
    consents,
    builtIns: [
      {
        ...ARTEMIS_ACTIVITY_APP(publicUrl),
        // Artemis is made below: nothing is asked before a request comes.
        has: (accountId) => artemis.accountData.has(accountId),
        usage: (accountId) => artemis.accountData.usage(accountId),
        export: (accountId, signal) => artemis.accountData.export(accountId, signal),
      },
      ...(accountData ?? []),
    ],
  });
  const usageService = createUsageService({
    gateway: accountDataGateway,
    storageService,
    marketplaceService,
    dataFolder: dirname(config.databasePath),
    logger: failureLogger,
  });
  const trashService = createTrashService({
    gateway: accountDataGateway,
    usage: usageService,
    recordActivity,
    logger: failureLogger,
  });
  const avatarImages = createAvatarImages({
    findAccount: accounts.findById,
    readFile: (fileId) => storageService.readPublic(fileId).content,
  });
  const exportService = createExportService({
    gateway: accountDataGateway,
    accountService,
    avatarImages,
    recordActivity,
    logger: failureLogger,
  });
  const installedNames = () => new Set(installations.list().map(({ appId }) => appId));
  const backups = createBackupService({
    restore:
      launcher && config.apps && config.updates
        ? {
            keyFromEnvironment: config.secretKey !== undefined,
            runtimeModules: config.apps.runtimeModules,
            restart,
          }
        : undefined,
    databasePath: config.databasePath,
    defaultFolder: config.backupFolder ?? join(dirname(config.databasePath), 'backups'),
    appsFolder: config.apps?.folder ?? null,
    coreHome: config.updates?.home ?? null,
    coreVersion: config.version,
    key,
    settings: instanceSettings,
    run: backupRunner,
    apps: () => marketplaceService.backupApps(),
    notCovered: () => {
      const installed = installedNames();
      return appService
        .list()
        .filter(({ id }) => !installed.has(id))
        .map(({ id, name, url }) => ({ appId: id, name, url }));
    },
    blocked: () => {
      if (coreUpdateService?.updating()) return 'Ismou is being updated: wait until it is back.';
      return marketplaceService.busy() ? 'Apps are being installed or updated.' : null;
    },
    dataSince: accounts.firstCreatedAt,
    recordActivity,
    failed: async ({ reason }) => {
      const administrators = accountService
        .list()
        .filter((each) => holdsPermission(each, 'admin:apps:write'));
      for (const { account } of administrators) {
        notificationService.fromCore({
          accountId: account.id,
          level: 'important',
          messages: {
            en: { title: 'The backup failed', body: reason.slice(0, 300) },
            // The schema's type names English only; every locale is read.
            ...({ fr: { title: 'La sauvegarde a échoué', body: reason.slice(0, 300) } } as object),
          },
          path: CORE_PAGE_PATHS.adminBackup,
          tag: 'backup',
        });
      }
    },
    logger: failureLogger,
  });
  const settingsService = createSettingsService({
    builtIns: [
      {
        ...ARTEMIS_ACTIVITY_APP(publicUrl),
        tint: 'pink',
        place: 'apps',
        last: true,
        scopes: ['account', 'administration'],
        administration: 'admin:apps:write',
        handler: ({ current }) =>
          createSettingsHandler(
            {
              administration: artemis.administrationSettings((accountId) => {
                const account = accountService.findWithPermissions(accountId)?.account;
                return account ? account.name || account.email : accountId;
              }),
              // Artemis is made below: no settings are asked before a request comes.
              account: artemis.accountSettings({
                accountId: current.account.id,
                name: current.account.name || current.account.email,
                administrator: holdsPermission(
                  { account: current.account, permissions: current.permissions },
                  'admin:apps:write',
                ),
              }),
            },
            { logger: failureLogger },
          ),
      },
      createCoreSettings({
        accountService,
        devices,
        signUpService,
        passwordResets,
        appService,
        entityTypeService,
        marketplaceService,
        nativeClientService,
        accountData: accountDataGateway,
        exportService,
        usage: usageService,
        trash: trashService,
        backups,
        serverKey: key,
        coreVersion: config.version,
        coreUrl: publicUrl,
        logger: failureLogger,
      }),
    ],
    gateway: createSettingsGateway({ fetch, signer }),
    appFields: createAppFields({ appService, consents }),
    appService,
    consents,
    accountService,
  });
  // Which single sign-on session a browser's apps signed in with: what signing it out ends.
  provider.on('authorization.success', ({ cookies: sent, oidc }) => {
    const token = sent.get(cookies.session.name);
    const { session } = oidc;
    if (token && session?.accountId) {
      browserSessions.linkOidcSession(token, session.accountId, session.uid);
    }
  });
  provider.on('grant.success', ({ oidc }) => {
    const grantId = oidc.entities.Grant?.jti;
    if (grantId && oidc.params?.grant_type === 'refresh_token') devices.seen(grantId);
  });
  // One grant type, three exchanges (RFC 8693): a session code redeemed by its app, or one a
  // native client asks for (`audience`, an app's id); otherwise an app asks for an entity grant.
  provider.registerGrantType(
    ENTITY_GRANT.grantType,
    (context) =>
      context.oidc.params[NATIVE_SESSION.audienceParam] === undefined &&
      context.oidc.params.subject_token_type !== NATIVE_SESSION.codeType
        ? entityGrants.exchange(context)
        : nativeSessionService.exchange(context),
    new Set([...ENTITY_GRANT_PARAMETERS, ...NATIVE_SESSION_PARAMETERS]),
  );
  const entityActionService = createEntityActionService({
    entityTypes: entityTypeService,
    appService,
    access: entityAccess,
    grants: entityGrants,
    signer,
    gateway: providerGateway,
  });
  const entityToolService = createEntityToolService({
    entityTypes: entityTypeService,
    access: entityAccess,
    gateway: providerGateway,
  });
  const entitySharingService = createEntitySharingService({
    entityTypes: entityTypeService,
    access: entityAccess,
    shares: entityShares,
    gateway: providerGateway,
    findAccounts: accounts.listByIds,
    recordActivity,
    shareChanged: changeReports.shareChanged,
    logger: failureLogger,
  });

  const pushSubscriptions = createPushSubscriptionRepository(database);
  const pushGateway = createPushGateway({
    settings: instanceSettings,
    secrets,
    coreUrl: publicUrl,
    fetch: pushFetch,
  });
  const notificationService = createNotificationService({
    notifications: createNotificationRepository(database),
    subscriptions: pushSubscriptions,
    push: pushGateway,
    appService,
    accountService,
    consents,
    sharing: entitySharingService,
    hub: changeHub,
    core: {
      name: 'Ismou',
      url: publicUrl,
      iconUrl: new URL(CORE_BRAND_ICON_PATHS.settings, publicUrl).href,
    },
    artemis: {
      name: 'Artemis',
      url: publicUrl,
      iconUrl: new URL(CORE_BRAND_ICON_PATHS.artemis, publicUrl).href,
    },
    logger: failureLogger,
  });
  if (runBackgroundJobs) notificationService.scheduleRetention();

  const artemisScope = createArtemisScope(entityTypeService);
  const artemisGuards = createArtemisGuards({ requireAccount, scope: artemisScope });
  const artemis = createArtemis({
    database,
    secrets,
    serviceSeeds: config.serviceSeeds,
    logger: failureLogger,
    background: runBackgroundJobs,
    ...artemisFetch,
    platform: {
      ...artemisGuards,
      notifications: {
        post: (notification) => notificationService.fromArtemis(notification),
        seen: (accountId, tag) => notificationService.seenByArtemis(accountId, tag),
      },
      apps: {
        listed: (accountId) =>
          appService
            .list()
            .filter((app) => consents.exists(accountId, app.id))
            .map(({ id, name, url }) => ({ id, name, url })),
      },
      preferences: {
        of: (accountId) => ({
          locale: accountService.findPreferences(accountId)?.locale ?? 'en',
        }),
      },
      storage: createArtemisStorage(storageService),
      changes: {
        topic: (accountId, topic) =>
          changeHub.publish(
            { accountIds: new Set([accountId]), appId: ARTEMIS_APP_ID },
            CHANGE_EVENTS.topic,
            { topic },
          ),
        everyone: (topic) =>
          changeHub.publish(
            {
              accountIds: new Set(accountService.list().map(({ account }) => account.id)),
              appId: ARTEMIS_APP_ID,
            },
            CHANGE_EVENTS.topic,
            { topic },
          ),
      },
      core: createArtemisEntityApi({
        publicUrl,
        accountService,
        scope: artemisScope,
        entityTypeService,
        entityService,
        entitySharingService,
        entityActionService,
        accessTokens,
        artemisScope,
        entityToolService,
        appService,
        logger,
      }),
    },
  });
  /** Forgets what was removed too long ago to be brought back. */
  async function purgeRemovals(now = new Date()) {
    appService.purgeRemoved(now);
    await marketplaceService.purgeRemoved(now);
  }
  if (runBackgroundJobs) scheduleRemovalPurge(() => purgeRemovals());
  if (runBackgroundJobs) {
    backups.recordRestore();
    void backups
      .startSchedule()
      .catch((error) => failureLogger.error({ err: error }, 'Backups could not be scheduled'));
  }
  // Once Artemis is made: its own notices are retried like the apps'.
  if (runBackgroundJobs) accountDeletionNotifier.scheduleRetries();
  /** The stream of changes of the core's own pages, held by their session. */
  const coreStream = (context: Context): CoreStream | undefined => {
    const token = cookies.session.read(context);
    const accountId = token ? browserSessions.findAccountId(token) : undefined;
    if (!token || !accountId) return undefined;
    return {
      accountId,
      appId: ARTEMIS_APP_ID,
      scope: { has: (permission) => artemisScope().includes(permission as never) },
      isValid: async () => browserSessions.findAccountId(token) === accountId,
      expiresAt: new Date(Date.now() + CORE_STREAM_MS),
    };
  };

  const api = createApiApp<{ Bindings: HttpBindings }>({
    publicUrl,
    routes: [
      new Hono().use('/api/*', retryAfterHeader),
      createBrandRoutes(),
      createBrowserSessionRoutes({ accountService, browserSessions, devices, cookies }),
      createPasswordResetRoutes({ passwordResets, accountService, cookies }),
      createSettingsRoutes({ settings: settingsService, requirePermissions }),
      createSignUpRoutes({ signUpService }),
      createCurrentAccountRoutes({ accountService, requirePermissions }),
      createAccountRoutes({ avatarImages }),
      createExportRoutes({ exportService, requirePermissions }),
      createAppRoutes({ appService, requirePermissions, requireApp }),
      createAppIconRoutes({ apps, icons: appIcons }),
      createMarketplaceRoutes({ marketplaceService, requirePermissions }),
      ...(coreUpdateService
        ? [createCoreUpdateRoutes({ coreUpdateService, requirePermissions })]
        : []),
      createLauncherRoutes({ launcherService, requireAccount }),
      createCommandRoutes({
        commandService: createCommandService({ coreUrl: publicUrl, appService, consents }),
        requirePermissions,
      }),
      createOpenRoutes({ coreUrl: publicUrl, appService }),
      createNotificationRoutes({
        notificationService,
        push: pushGateway,
        subscriptions: pushSubscriptions,
        browserSessions,
        requireApp,
        requireAccount,
        requirePermissions,
        isNativeClient: (clientId) => nativeClientService.find(clientId) !== undefined,
      }),
      createDisplayRoutes({ accountService, requireAccount }),
      createUsageRoutes({ requireAccount, usage: usageService }),
      createDirectoryRoutes({ accountService, shares: entityShares, requireAccount }),
      createEntityTypeRoutes({ entityTypeService, entityService, requireAccount, artemisScope }),
      createEntityRoutes({
        entityService,
        entitySharingService,
        entityActionService,
        requireAccount,
        accessTokens,
        artemisScope,
      }),
      createOidcRoutes({
        coreUrl: publicUrl,
        provider,
        interactionService,
        browserSessions,
        cookies,
      }),
      createStorageRoutes({ storageService, requireApp }),
      createActivityRoutes({ activityLog, requirePermissions, requireApp }),
      createChangeRoutes({
        hub: changeHub,
        changeReports,
        accessTokens,
        accountService,
        requireApp,
        coreStream,
        artemisScope,
      }),
      ...artemis.routes,
      createArtemisSessionRoutes({
        coreUrl: publicUrl,
        accountService,
        requirePermissions: artemisGuards.requirePermissions,
      }),
      createSearchRoutes({
        searchService: createSearchService({
          entityTypes: entityTypeService,
          entityService,
          appService,
          logger: failureLogger,
        }),
        requirePermissions,
      }),
    ],
    webClient: webRoot
      ? {
          root: webRoot,
          // The bar apps frame has a bundle of its own, which routes nothing else.
          pages: { [CORE_PAGE_PATHS.bar]: 'bar.html', [CORE_PAGE_PATHS.barSignedIn]: 'bar.html' },
          serverPrefixes: [
            '/api/',
            CORE_PROTOCOL_PATHS.open,
            BRAND_ICONS_PREFIX,
            PUBLIC_FILES_PREFIX,
            `${CORE_PROTOCOL_PATHS.oidcIssuer}/`,
            INTERACTION_PREFIX,
          ],
        }
      : undefined,
    // Apps' switchers display the icons of Account and Admin; apps display public files.
    crossOriginResources: [BRAND_ICONS_PREFIX, PUBLIC_FILES_PREFIX],
    // Routes apps' servers alone call, so that one without a token is told so. No route a
    // cookie authenticates may lie under one: the apps are one site with the core.
    csrfExemptPrefixes: [
      CORE_STORAGE_PATHS.files,
      CORE_ACTIVITY_PATHS.reports,
      CORE_CHANGE_PATHS.reports,
    ],
    // The bar, which every app frames: the only page of the core another origin may.
    embeddable: {
      paths: [CORE_PAGE_PATHS.bar],
      ancestors: async () => appService.origins(),
    },
    logger,
  });
  if (runBackgroundJobs) void marketplaceService.startInstalled();

  // The apps the core runs answer at their own origin with their own stack; the core's stays out.
  const installedApps = createInstalledAppProxy({ marketplaceService });
  const app = new Hono<{ Bindings: HttpBindings }>()
    // Apps' switchers display the apps' icons too: `crossOriginResources` names prefixes only.
    .use(CORE_WEB_API_PATHS.appIcon, async (context, next) => {
      await next();
      context.res.headers.set('cross-origin-resource-policy', 'cross-origin');
    })
    .all('*', async (context) => {
      const socket = context.env?.incoming?.socket;
      const response = await installedApps(context.req.raw, {
        address: socket?.remoteAddress,
        port: socket?.localPort,
      });
      if (response) return response;
      const own = await api.fetch(context.req.raw, context.env);
      return restrictPage(own, context.req.path, appService.origins, repositoryOrigins);
    });
  /**
   * The WebSocket upgrades of the apps the core runs, passed on to them (the HTTP server's
   * `upgrade` event, which Hono never sees): `false` for any other, which the core refuses.
   */
  return Object.assign(app, {
    upgrade: createInstalledAppUpgrade({ marketplaceService }),
    /** Ends the pages' streams of changes: the server is shutting down. */
    closeStreams: changeHub.closeAll,
    /** Forgets now what was removed too long ago: the background jobs do it every minute. */
    purgeRemovals,
    /** The instance's backups. */
    backups,
    /** Where accounts are signed in. */
    devices,
    /** Links to choose a new password: the settings page gives them. */
    passwordResets,
    /** The types' tools: Artemis's only way to run one. */
    entityTools: entityToolService,
    /** Ends the answers Artemis is writing, and its background work. */
    stopArtemis: artemis.stop,
  });
}
