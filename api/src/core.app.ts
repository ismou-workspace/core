import { randomBytes } from 'node:crypto';
import type { HttpBindings } from '@hono/node-server';
import {
  CHANGE_EVENTS,
  CORE_ACTIVITY_PATHS,
  CORE_API_PATHS,
  CORE_CHANGE_PATHS,
  CORE_PROTOCOL_PATHS,
  CORE_STORAGE_PATHS,
  coreIssuerUrl,
  ENTITY_GRANT,
  NATIVE_SESSION,
} from '@ismou-workspace/contracts';
import {
  CORE_ASSISTANT_EMBED_PATH,
  CORE_BRAND_ICON_PATHS,
  CORE_WEB_API_PATHS,
} from '@ismou-workspace/core-contracts';
import {
  createApiApp,
  createRoutedFetch,
  createSecretBox,
  createSilentLogger,
  type Logger,
  type SecretBox,
} from '@ismou-workspace/server-kit';
import { normalizeImage } from '@ismou-workspace/server-kit/images';
import { type Context, Hono } from 'hono';
import { BUILT_INS, type BuiltIns } from './built-ins';
import type { CoreConfig } from './core.config';
import type { CoreDatabase } from './database/core-database';
import { createAccountRepository } from './modules/accounts/account.repository';
import { createAccountRoutes } from './modules/accounts/account.routes';
import { createAccountService } from './modules/accounts/account.service';
import { createAvatarImages } from './modules/accounts/avatar-images';
import { createCurrentAccountRoutes } from './modules/accounts/current-account.routes';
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
import { createRequireApp } from './modules/apps/require-app.middleware';
import { createSecurityEventService } from './modules/apps/security-event.service';
import { type ArtemisOptions, createArtemis } from './modules/artemis/artemis';
import { ARTEMIS_APP_ID } from './modules/artemis/platform';
import { createArtemisEntityApi } from './modules/artemis-host/artemis-entity-api';
import { createArtemisGuards } from './modules/artemis-host/artemis-guards';
import { retireArtemisApp } from './modules/artemis-host/artemis-retirement';
import { createArtemisScope } from './modules/artemis-host/artemis-scope';
import { createArtemisSessionRoutes } from './modules/artemis-host/artemis-session.routes';
import { createArtemisStorage } from './modules/artemis-host/artemis-storage';
import { type CoreStream, createChangeRoutes } from './modules/changes/change.routes';
import { createChangeHub } from './modules/changes/change-hub.service';
import { createChangeReportService } from './modules/changes/change-report.service';
import { createAppConsentRepository } from './modules/consents/app-consent.repository';
import { createCoreUpdateRoutes } from './modules/core-update/core-update.routes';
import { createCoreUpdateService } from './modules/core-update/core-update.service';
import type { UpdateMessage } from './modules/core-update/launcher.protocol';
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
import { createProviderGateway } from './modules/entities/provider.gateway';
import { createEntityTypeRoutes } from './modules/entity-types/entity-type.routes';
import { createEntityTypeService } from './modules/entity-types/entity-type.service';
import { BRAND_ICONS_PREFIX, createBrandRoutes } from './modules/launcher/brand.routes';
import { createLauncherRoutes } from './modules/launcher/launcher.routes';
import { createLauncherService } from './modules/launcher/launcher.service';
import { createAppBundleStore } from './modules/marketplace/app-bundle.store';
import { createAppPackageGateway } from './modules/marketplace/app-package.gateway';
import type { AppSupervisor } from './modules/marketplace/app-process.supervisor';
import { createAppRepositoryRepository } from './modules/marketplace/app-repository.repository';
import { createInstallationRepository } from './modules/marketplace/installation.repository';
import { createInstalledAppProxy } from './modules/marketplace/installed-app.proxy';
import { createInstalledAppUpgrade } from './modules/marketplace/installed-app.upgrade';
import { createMarketplaceRoutes } from './modules/marketplace/marketplace.routes';
import { createMarketplaceService } from './modules/marketplace/marketplace.service';
import { createMarketplaceSettingRepository } from './modules/marketplace/marketplace-setting.repository';
import { createNativeClientRepository } from './modules/native-clients/native-client.repository';
import { createNativeClientRoutes } from './modules/native-clients/native-client.routes';
import { createNativeClientService } from './modules/native-clients/native-client.service';
import { createNativeSessionRepository } from './modules/native-clients/native-session.repository';
import {
  createNativeSessionService,
  NATIVE_SESSION_PARAMETERS,
  type NativeSessionService,
} from './modules/native-clients/native-session.service';
import { createAccessTokenService } from './modules/oidc/access-token.service';
import { createInteractionService } from './modules/oidc/interaction.service';
import { coreApiResource, createOidcProvider } from './modules/oidc/oidc.provider';
import { createOidcRoutes } from './modules/oidc/oidc.routes';
import { createOidcRecordRepository } from './modules/oidc/oidc-record.repository';
import { createOidcSecretRepository } from './modules/oidc/oidc-secret.repository';
import { createTokenSigner } from './modules/oidc/token-signer.service';
import { createSearchRoutes } from './modules/search/search.routes';
import { createSearchService } from './modules/search/search.service';
import { createBrowserSessionRepository } from './modules/sessions/browser-session.repository';
import { createBrowserSessionRoutes } from './modules/sessions/browser-session.routes';
import { createBrowserSessionService } from './modules/sessions/browser-session.service';
import { createCoreCookies } from './modules/sessions/core.cookies';
import { createRequireAccount } from './modules/sessions/require-account.middleware';
import { createRequirePermissions } from './modules/sessions/require-permissions.middleware';
import { createInstanceSettingRepository } from './modules/settings/instance-setting.repository';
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
 * What the core's own pages may run: their build's scripts, and the dictation's audio worklet
 * (a `blob:`). Artemis shows what models, the web and apps wrote on the origin of Account and
 * Admin: nothing written into a page runs there.
 */
const PAGE_SCRIPT_POLICY = "script-src 'self' blob:; object-src 'none'; base-uri 'self'";

/** The pages `oidc-provider` writes post their own forms by script: left as they are. */
function restrictScripts(response: Response, path: string): Response {
  const html = response.headers.get('content-type')?.startsWith('text/html');
  const authorization =
    path.startsWith(`${CORE_PROTOCOL_PATHS.oidcIssuer}/`) || path.startsWith(INTERACTION_PREFIX);
  if (!html || authorization) return response;
  const policy = response.headers.get('content-security-policy');
  response.headers.set(
    'content-security-policy',
    policy ? `${policy}; ${PAGE_SCRIPT_POLICY}` : PAGE_SCRIPT_POLICY,
  );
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
   * Seals Artemis's service keys in the database, under the core's key (`loadSecretKey`); by
   * default a key kept in memory, for tests.
   */
  secrets?: SecretBox;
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
  secrets = createSecretBox(randomBytes(32)),
  artemisFetch,
}: CoreAppOptions) {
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
  const oidcSecrets = createOidcSecretRepository(database);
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

  const browserSessions = createBrowserSessionService({
    sessions: createBrowserSessionRepository(database),
    recordActivity,
  });
  const storageService = createStorageService({
    files: createStoredFileRepository(database),
    coreUrl: publicUrl,
    recordActivity,
  });
  const signUpService = createSignUpService({
    settings: createInstanceSettingRepository(database),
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
    revokeOtherBrowserSessions: browserSessions.revokeOthers,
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
    },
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
    isNativeClient: (clientId) => nativeClientRecords.find(clientId) !== undefined,
    consents,
    deleteAppFiles: storageService.deleteAllOf,
    refreshIcon: appIconService.refresh,
    recordActivity,
    logger: failureLogger,
  });
  const installations = createInstallationRepository(database);
  const appRepositories = createAppRepositoryRepository(database);
  const marketplaceService = createMarketplaceService({
    coreUrl: publicUrl,
    // Apps wait while the core is being updated: it restarts them all.
    coreUpdating: () => coreUpdateService?.updating() ?? false,
    coreInternalUrl: `http://127.0.0.1:${config.port}`,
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
    settings: createMarketplaceSettingRepository(database),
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
    recordActivity,
  });
  const launcherService = createLauncherService({
    coreUrl: publicUrl,
    appService,
    assistantAvailable: () => artemis.available(),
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
  const entitySharingService = createEntitySharingService({
    entityTypes: entityTypeService,
    access: entityAccess,
    shares: entityShares,
    gateway: providerGateway,
    findAccounts: accounts.listByIds,
    recordActivity,
    shareChanged: changeReports.shareChanged,
  });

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
      storage: createArtemisStorage(storageService),
      changes: {
        topic: (accountId, topic) =>
          changeHub.publish(
            { accountIds: new Set([accountId]), appId: ARTEMIS_APP_ID },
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
        logger,
      }),
    },
  });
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
      createBrandRoutes(),
      createBrowserSessionRoutes({ accountService, browserSessions, cookies }),
      createSignUpRoutes({ signUpService, requirePermissions }),
      createCurrentAccountRoutes({ accountService, requirePermissions, cookies }),
      createAccountRoutes({
        accountService,
        avatarImages: createAvatarImages({
          findAccount: accounts.findById,
          readFile: (fileId) => storageService.readPublic(fileId).content,
        }),
        requirePermissions,
      }),
      createAppRoutes({ appService, requirePermissions, requireApp }),
      createAppIconRoutes({ apps, icons: appIcons }),
      createNativeClientRoutes({ nativeClientService, requirePermissions }),
      createMarketplaceRoutes({ marketplaceService, requirePermissions }),
      ...(coreUpdateService
        ? [createCoreUpdateRoutes({ coreUpdateService, requirePermissions })]
        : []),
      createLauncherRoutes({ launcherService, requireAccount }),
      createDirectoryRoutes({ accountService, requireAccount }),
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
        searchService: createSearchService({ apps: appService, accounts, installations }),
        requirePermissions,
      }),
    ],
    webClient: webRoot
      ? {
          root: webRoot,
          // The page apps frame has a bundle of its own, which routes nothing else.
          pages: { [CORE_ASSISTANT_EMBED_PATH]: 'embed.html' },
          serverPrefixes: [
            '/api/',
            BRAND_ICONS_PREFIX,
            PUBLIC_FILES_PREFIX,
            `${CORE_PROTOCOL_PATHS.oidcIssuer}/`,
            INTERACTION_PREFIX,
          ],
        }
      : undefined,
    // Apps' switchers display the icons of Account and Admin; apps display public files.
    crossOriginResources: [BRAND_ICONS_PREFIX, PUBLIC_FILES_PREFIX],
    // Apps' servers authenticate with bearer tokens, which no cross-site form can send.
    csrfExemptPrefixes: [
      CORE_STORAGE_PATHS.files,
      CORE_ACTIVITY_PATHS.reports,
      CORE_CHANGE_PATHS.reports,
      CORE_API_PATHS.appManifest,
    ],
    // Artemis's panel, framed by every app's dock.
    embeddable: {
      paths: [CORE_ASSISTANT_EMBED_PATH],
      ancestors: async () => appService.origins(),
    },
    logger,
  });
  const bundles =
    config.apps && supervisor
      ? createAppBundleStore({
          appsFolder: config.apps.folder,
          runtimeModules: config.apps.runtimeModules,
        })
      : undefined;
  /** The app Artemis was goes before the installed apps start. */
  const retired = retireArtemisApp({
    apps,
    appService,
    installations,
    bundles,
    repositories: appRepositories,
    logger: failureLogger,
  });
  if (runBackgroundJobs) {
    void retired
      .catch((error) => failureLogger.error({ err: error }, 'Artemis’s old app stays'))
      .then(() => marketplaceService.startInstalled());
  }

  // The apps the core runs answer at `/apps/<id>` with their own stack; the core's stays out.
  const installedApps = createInstalledAppProxy({ marketplaceService });
  const app = new Hono<{ Bindings: HttpBindings }>()
    // Apps' switchers display the apps' icons too: `crossOriginResources` names prefixes only.
    .use(CORE_WEB_API_PATHS.appIcon, async (context, next) => {
      await next();
      context.res.headers.set('cross-origin-resource-policy', 'cross-origin');
    })
    .all('*', async (context) => {
      const response = await installedApps(
        context.req.raw,
        context.env?.incoming?.socket.remoteAddress,
      );
      if (response) return response;
      const own = await api.fetch(context.req.raw, context.env);
      return restrictScripts(own, context.req.path);
    });
  /**
   * The WebSocket upgrades of the apps the core runs, passed on to them (the HTTP server's
   * `upgrade` event, which Hono never sees): `false` for any other, which the core refuses.
   */
  return Object.assign(app, {
    upgrade: createInstalledAppUpgrade({ marketplaceService }),
    /** Ends the pages' streams of changes: the server is shutting down. */
    closeStreams: changeHub.closeAll,
    /** Ends the answers Artemis is writing, and its background work. */
    stopArtemis: artemis.stop,
  });
}
