import {
  ACCOUNT_DATA_TOKEN_TYPE,
  type AccountDataKind,
  APP_PROTOCOL_PATHS,
  appEndpoint,
  type TrashEmptied,
  TrashEmptiedSchema,
  type UsageAnswer,
  UsageAnswerSchema,
} from '@ismou-workspace/contracts';
import type { EnrolledApp } from '@ismou-workspace/core-contracts';
import type { ExportFile } from '@ismou-workspace/server-kit';
import type { AppService } from '../apps/app.service';
import type { AppConsentRepository } from '../consents/app-consent.repository';
import type { TokenSigner } from '../oidc/token-signer.service';
import { tarFiles } from './tar-files';

const TOKEN_TTL_MS = 60_000;
/** An export that sends nothing for this long is given up. */
const EXPORT_STALL_MS = 60_000;

/** Who keeps data of an account, asked for it: only what it can answer is there. */
export interface AccountDataHolder {
  id: string;
  name: string;
  iconUrl: string;
  usage?: (signal: AbortSignal) => Promise<UsageAnswer>;
  /** Its files in standard formats, paths under its own folder, read one at a time. */
  export?: (signal: AbortSignal) => AsyncIterable<ExportFile>;
  emptyTrash?: (signal: AbortSignal) => Promise<TrashEmptied>;
}

/** A part of the core keeping data of its own (Artemis), answering in process. */
export interface BuiltInAccountData {
  id: string;
  name: string;
  iconUrl: string;
  /** Whether it keeps anything of the account; left out: it always may. */
  has?: (accountId: string) => boolean;
  usage?: (accountId: string, signal: AbortSignal) => Promise<UsageAnswer>;
  export?: (accountId: string, signal: AbortSignal) => AsyncIterable<ExportFile>;
  emptyTrash?: (accountId: string, signal: AbortSignal) => Promise<TrashEmptied>;
}

export interface AccountDataGatewayOptions {
  fetch: typeof globalThis.fetch;
  signer: Pick<TokenSigner, 'sign'>;
  appService: Pick<AppService, 'list' | 'find'>;
  consents: Pick<AppConsentRepository, 'exists'>;
  builtIns?: readonly BuiltInAccountData[] | undefined;
  exportStallMs?: number | undefined;
}

/** The chunks of a body, the sender given up when one is too long in coming. */
async function* readWithin(
  body: ReadableStream<Uint8Array>,
  stallMs: number,
  stalled: AbortController,
) {
  const reader = body.getReader();
  try {
    for (;;) {
      // Only the wait for the app counts, not the time taken to use what it sent.
      const timer = setTimeout(() => stalled.abort(), stallMs);
      const { done, value } = await reader.read().finally(() => clearTimeout(timer));
      if (done) return;
      yield value;
    }
  } finally {
    reader.cancel().catch(() => {});
  }
}

/** What the core asks the apps about an account's data, each call with a token for one thing. */
export function createAccountDataGateway({
  fetch,
  signer,
  appService,
  consents,
  builtIns = [],
  exportStallMs = EXPORT_STALL_MS,
}: AccountDataGatewayOptions) {
  async function call(
    app: EnrolledApp,
    accountId: string,
    kind: AccountDataKind,
    path: string,
    { method = 'GET', signal }: { method?: string; signal: AbortSignal },
  ) {
    const token = await signer.sign(
      ACCOUNT_DATA_TOKEN_TYPE,
      app.id,
      { sub: accountId, scope: kind },
      TOKEN_TTL_MS,
    );
    const response = await fetch(appEndpoint(app.url, path), {
      method,
      headers: { authorization: `Bearer ${token}` },
      redirect: 'error',
      signal,
    });
    if (!response.ok || !response.body) {
      await response.body?.cancel();
      throw new Error(`${app.id} answered ${response.status} to ${kind}.`);
    }
    return response as Response & { body: ReadableStream<Uint8Array> };
  }

  async function* exportOf(app: EnrolledApp, accountId: string, signal: AbortSignal) {
    const stalled = new AbortController();
    const timer = setTimeout(() => stalled.abort(), exportStallMs);
    const response = await call(app, accountId, 'export', APP_PROTOCOL_PATHS.export, {
      signal: AbortSignal.any([signal, stalled.signal]),
    }).finally(() => clearTimeout(timer));
    yield* tarFiles(readWithin(response.body, exportStallMs, stalled));
  }

  function holderOf(app: EnrolledApp, accountId: string): AccountDataHolder {
    const kinds = appService.find(app.id)?.manifest.accountData ?? [];
    return {
      id: app.id,
      name: app.name,
      iconUrl: app.iconUrl,
      ...(kinds.includes('usage') && {
        usage: async (signal) => {
          const response = await call(app, accountId, 'usage', APP_PROTOCOL_PATHS.usage, {
            signal,
          });
          return UsageAnswerSchema.parse(await response.json());
        },
      }),
      ...(kinds.includes('export') && {
        export: (signal) => exportOf(app, accountId, signal),
      }),
      ...(kinds.includes('trash') && {
        emptyTrash: async (signal) => {
          const response = await call(app, accountId, 'trash', APP_PROTOCOL_PATHS.emptyTrash, {
            method: 'POST',
            signal,
          });
          return TrashEmptiedSchema.parse(await response.json());
        },
      }),
    };
  }

  return {
    /** The core's own parts, then every app the account allowed that answers something. */
    holdersOf(accountId: string): AccountDataHolder[] {
      const kept = builtIns.filter(({ has }) => has?.(accountId) ?? true);
      const own = kept.map(({ id, name, iconUrl, usage, export: files, emptyTrash }) => ({
        id,
        name,
        iconUrl,
        ...(usage && { usage: (signal: AbortSignal) => usage(accountId, signal) }),
        ...(files && { export: (signal: AbortSignal) => files(accountId, signal) }),
        ...(emptyTrash && { emptyTrash: (signal: AbortSignal) => emptyTrash(accountId, signal) }),
      }));
      const apps = appService
        .list()
        .filter((app) => consents.exists(accountId, app.id))
        .map((app) => holderOf(app, accountId))
        .filter(({ usage, export: files, emptyTrash }) => usage || files || emptyTrash);
      return [...own, ...apps];
    },
  };
}

export type AccountDataGateway = ReturnType<typeof createAccountDataGateway>;
