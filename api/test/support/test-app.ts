import { randomUUID } from 'node:crypto';
import {
  createPlatform,
  type Handlers,
  type Platform,
  type Providers,
  platformTables,
} from '@ismou-workspace/app-server';
import {
  APP_KEY_ALGORITHM,
  APP_PROTOCOL_PATHS,
  type AppManifest,
  type AppManifestDeclaration,
  coreIssuerUrl,
  EntityGrantTargetSchema,
  type TypePermission,
} from '@ismou-workspace/contracts';
import { handleError } from '@ismou-workspace/server-kit';
import { createTestDatabase, startTestServer } from '@ismou-workspace/test-kit';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { importJWK, SignJWT } from 'jose';
import { NOTE_TYPES } from './test-types';

export const SAMPLE_MANIFEST: AppManifestDeclaration = {
  id: 'notes',
  name: 'Notes',
  description: 'A sample app, built only from the generic app kit.',
  permissions: ['account:read', 'notes.note:read', 'notes.note:write'],
  types: NOTE_TYPES,
};

/** Settings with nothing in them, for a manifest that only declares some. */
export const EMPTY_SETTINGS = {
  account: {
    overview: () => ({ rows: [] }),
    pages: { main: { read: () => ({ title: 'Settings', blocks: [] }) } },
  },
} as unknown as NonNullable<TestAppOptions['settings']>;

/** Route of the sample app guarded by `notes.note:read`. */
export const PROTECTED_PATH = '/api/protected';

/**
 * Route of the sample app exchanging its session's token for an entity grant
 * (`platform.entityGrants`): POST `{ target, permissions }` → the grant.
 */
export const ENTITY_GRANT_PATH = '/api/entity-grants';

export interface TestAppOptions {
  manifest?: AppManifestDeclaration;
  providers?: Providers;
  /** Its `server` actions, given the platform's calls to the core (made once it runs). */
  handlers?: (core: () => Platform['core']) => Handlers;
  /** Its settings, one definition for each scope its manifest declares. */
  settings?: Parameters<typeof createPlatform>[0]['settings'];
  /** What it answers of an account's data. */
  accountData?: Parameters<typeof createPlatform>[0]['accountData'];
  /** Routes of its own besides the platform's (its kinds' templates...). */
  routes?: Hono;
  /** The origin it is reached at, when another server passes its requests on (the core's apps). */
  publicUrl?: string;
}

/**
 * A sample app of the platform, built from the real `@ismou-workspace/app-server`: it knows only its
 * core, and the core knows nothing about it until an administrator enrolls its manifest.
 */
export async function startTestApp(
  coreUrl: string,
  {
    manifest = SAMPLE_MANIFEST,
    providers,
    handlers,
    settings,
    accountData,
    routes,
    publicUrl,
  }: TestAppOptions = {},
) {
  const database = await createTestDatabase(platformTables);
  /** Every account the core announced as deleted, in order. */
  const deletedAccounts: string[] = [];

  const server = await startTestServer((origin) => {
    const appUrl = publicUrl ?? origin;
    const platform: Platform = createPlatform({
      database,
      config: { appUrl, coreUrl, manifest },
      providers,
      handlers: handlers?.(() => platform.core),
      settings,
      accountData,
      onAccountDeleted: (accountId) => {
        deletedAccounts.push(accountId);
      },
    });
    return new Hono()
      .route('/', platform.routes)
      .route('/', routes ?? new Hono())
      .get(PROTECTED_PATH, platform.requirePermissions('notes.note:read'), (context) =>
        context.json({ accountId: context.get('current').account.id }),
      )
      .post(ENTITY_GRANT_PATH, platform.requirePermissions(), async (context) => {
        const { target, permissions } = (await context.req.json()) as {
          target: unknown;
          permissions: TypePermission[];
        };
        // No session, no token to exchange.
        const session = context.get('appSession');
        if (!session) throw new HTTPException(403, { message: 'No session to exchange.' });
        const grant = await platform.entityGrants.exchange(
          session,
          EntityGrantTargetSchema.parse(target),
          permissions,
        );
        return context.json(grant);
      })
      .onError(handleError).fetch;
  });

  const url = publicUrl ?? server.url;
  const endpoint = (path: string) => `${url}${path}`;

  /** POSTs `form` to the core's token endpoint with a client assertion signed with the app's key. */
  async function tokenRequest(form: Record<string, string>): Promise<Response> {
    const [key] = database.select().from(platformTables.appKeys).all();
    if (!key) throw new Error('The app has no key yet.');
    const issuer = coreIssuerUrl(coreUrl);
    const assertion = await new SignJWT({})
      .setProtectedHeader({ alg: APP_KEY_ALGORITHM, kid: key.kid })
      .setIssuer(manifest.id)
      .setSubject(manifest.id)
      .setAudience(issuer)
      .setJti(randomUUID())
      .setIssuedAt()
      .setExpirationTime('1m')
      .sign(await importJWK(key.privateJwk, APP_KEY_ALGORITHM));
    return fetch(`${issuer}/token`, {
      method: 'POST',
      body: new URLSearchParams({
        ...form,
        client_assertion_type: 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer',
        client_assertion: assertion,
      }),
    });
  }

  return {
    ...server,
    /** Its URL, an origin. */
    url,
    /** Where its server listens (its URL, unless another server passes its requests on). */
    serverUrl: server.url,
    id: manifest.id,
    deletedAccounts,
    endpoint,
    /** The manifest the app shows, as an administrator copies it. */
    async manifest(): Promise<AppManifest> {
      return (await (await fetch(endpoint(APP_PROTOCOL_PATHS.manifest))).json()) as AppManifest;
    },
    /** A token request of the app, authenticated as its server does (`private_key_jwt`). */
    tokenRequest,
    /** An access token of the app itself (`client_credentials`), asked for as its server does. */
    requestAppToken: () => tokenRequest({ grant_type: 'client_credentials' }),
    /** Access tokens the app holds for its sessions, as its server would present them. */
    accessTokens: () =>
      database
        .select({ accessToken: platformTables.appSessions.accessToken })
        .from(platformTables.appSessions)
        .all()
        .map((row) => row.accessToken),
    /** The access token the app holds for the account's session, as its server presents it. */
    accessTokenOf(accountId: string): string {
      const session = database
        .select()
        .from(platformTables.appSessions)
        .all()
        .find(({ accountId: owner }) => owner === accountId);
      if (!session) throw new Error('The account has no session in the app.');
      return session.accessToken;
    },
    /** Payloads of the ID tokens the app received, oldest first. */
    idTokenClaims: () =>
      database
        .select({ idToken: platformTables.appSessions.idToken })
        .from(platformTables.appSessions)
        .all()
        .map(
          ({ idToken }) =>
            JSON.parse(Buffer.from(idToken.split('.')[1] ?? '', 'base64url').toString()) as Record<
              string,
              unknown
            >,
        ),
    /** How many sessions the app holds. */
    sessionCount: () => database.select().from(platformTables.appSessions).all().length,
  };
}

export type TestApp = Awaited<ReturnType<typeof startTestApp>>;

/** The app's own token, or a failure. */
export async function appTokenOf(app: TestApp): Promise<string> {
  const response = await app.requestAppToken();
  const body = (await response.json()) as { access_token?: string };
  if (!response.ok || !body.access_token) throw new Error(`No app token (${response.status}).`);
  return body.access_token;
}
