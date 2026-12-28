import type { SettingsCall, SettingsHandler } from '@ismou-workspace/app-server';
import {
  APP_PROTOCOL_PATHS,
  ApiErrorBodySchema,
  appEndpoint,
  fillPath,
  type Locale,
  SETTINGS_CALL_PART,
  SETTINGS_PARAMS,
  SETTINGS_TOKEN_TYPE,
  SettingsListPageSchema,
  SettingsOptionsSchema,
  SettingsOverviewSchema,
  SettingsPageSchema,
  SettingsResultSchema,
  type SettingsScope,
  settingsFilePart,
} from '@ismou-workspace/contracts';
import { FieldError } from '@ismou-workspace/server-kit';
import { HTTPException } from 'hono/http-exception';
import type { z } from 'zod';
import { inertResponse } from '../entities/provider.gateway';
import type { TokenSigner } from '../oidc/token-signer.service';
import { mapPieces } from './settings-json';

/** The list of every app's settings waits for no app longer than this. */
export const SETTINGS_OVERVIEW_TIMEOUT_MS = 3_000;
export const SETTINGS_REQUEST_TIMEOUT_MS = 10_000;
/** A file sent or received takes longer to go through. */
export const SETTINGS_FILE_TIMEOUT_MS = 120_000;
/** The most a JSON answer may hold. */
export const SETTINGS_ANSWER_BYTES = 2 * 1024 * 1024;
const SETTINGS_TOKEN_TTL_MS = 60_000;

const NOT_RESPONDING: Record<Locale, (app: string) => string> = {
  en: (app) => `${app} isn't responding.`,
  fr: (app) => `${app} ne répond pas.`,
};

/** The refusals of an app that the person is told as it says them. */
const PASSED_STATUSES = new Set([403, 404, 409, 422]);

export interface SettingsApp {
  id: string;
  name: string;
  url: string;
}

export interface SettingsGatewayOptions {
  fetch: typeof globalThis.fetch;
  signer: Pick<TokenSigner, 'sign'>;
}

interface AppRequest {
  scope: SettingsScope;
  call: SettingsCall;
  path: string;
  method?: string;
  query?: Record<string, string | undefined>;
  body?: string | FormData;
  /** The action the account's password was checked for, said in the token. */
  confirmed?: string | undefined;
  timeoutMs?: number;
}

/** The body, up to `SETTINGS_ANSWER_BYTES`: throws past it. */
async function readJson(response: Response): Promise<unknown> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body ?? []) {
    size += chunk.byteLength;
    if (size > SETTINGS_ANSWER_BYTES) throw new Error('The answer is too large.');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

const isFile = (response: Response) =>
  response.headers.has('content-disposition') ||
  !/^application\/json\b/i.test(response.headers.get('content-type') ?? '');

/** The app's file, inert, and saved rather than shown whatever the app says. */
function downloadOf(response: Response): Response {
  const file = inertResponse(response, ['content-type', 'content-disposition', 'content-length']);
  const [, ...rest] = (file.headers.get('content-disposition') ?? '').split(';');
  file.headers.set('content-disposition', ['attachment', ...rest].join(';'));
  file.headers.set('cache-control', 'no-store');
  return file;
}

/**
 * The paths an answer names are the app's: made absolute on its origin. One that leads off it
 * makes the answer invalid (`appEndpoint` throws).
 */
function resolvePaths<Answer>(appUrl: string, answer: Answer): Answer {
  return mapPieces(answer, (piece) => {
    for (const key of ['path', 'image', 'open']) {
      const path = piece[key];
      if (typeof path === 'string') piece[key] = appEndpoint(appUrl, path);
    }
    return piece;
  });
}

/**
 * Calls an app's settings (`docs/architecture/settings.md` of the SDK), each call with a token
 * the core signs for it, and checks every answer. Nothing sent or received is kept or logged.
 */
export function createSettingsGateway({ fetch, signer }: SettingsGatewayOptions) {
  /**
   * The handler of one app's settings, shaped as the ones the core holds itself. `administrator`:
   * the account asking administers the platform's apps, which the app is told.
   */
  function handlerFor(app: SettingsApp, administrator: boolean): SettingsHandler {
    const failed = (locale: Locale) =>
      new HTTPException(502, { message: NOT_RESPONDING[locale](app.name) });

    /** The app's refusal, as far as the person may read it; `502` for any other failure. */
    async function refusalOf(response: Response, locale: Locale): Promise<HTTPException> {
      if (!PASSED_STATUSES.has(response.status)) return failed(locale);
      const body = ApiErrorBodySchema.safeParse(await readJson(response).catch(() => undefined));
      if (!body.success) return failed(locale);
      const { message, fields } = body.data.error;
      return response.status === 422 && fields
        ? new FieldError(fields, message)
        : new HTTPException(response.status as 403 | 404 | 409 | 422, { message });
    }

    /**
     * Sends a call and hands the answer to `read`, within the time the call has. A file is not
     * read here: its bytes have `SETTINGS_FILE_TIMEOUT_MS` to go through.
     */
    async function send<Read>(
      { scope, call, path, method, query, body, confirmed, timeoutMs }: AppRequest,
      read: (response: Response, extend: () => void) => Promise<Read>,
    ): Promise<Read> {
      const url = new URL(appEndpoint(app.url, path));
      const parameters = {
        ...query,
        [SETTINGS_PARAMS.of]: call.of,
        [SETTINGS_PARAMS.locale]: call.locale,
        [SETTINGS_PARAMS.vocabulary]: String(call.vocabulary),
      };
      for (const [name, value] of Object.entries(parameters)) {
        if (value !== undefined) url.searchParams.set(name, value);
      }
      const token = await signer.sign(
        SETTINGS_TOKEN_TYPE,
        app.id,
        {
          sub: call.accountId,
          scope,
          ...(confirmed && { confirmed }),
          ...(administrator && { administrator }),
        },
        SETTINGS_TOKEN_TTL_MS,
      );
      const abort = new AbortController();
      let timer = setTimeout(() => abort.abort(), timeoutMs ?? SETTINGS_REQUEST_TIMEOUT_MS);
      /** The body still has to go through: it gets the time of a file, then is cut. */
      const extend = () => {
        clearTimeout(timer);
        timer = setTimeout(() => abort.abort(), SETTINGS_FILE_TIMEOUT_MS);
        timer.unref();
      };
      let extended = false;
      try {
        const response = await fetch(url, {
          method: method ?? 'GET',
          body,
          redirect: 'error',
          signal: abort.signal,
          headers: {
            authorization: `Bearer ${token}`,
            ...(typeof body === 'string' && { 'content-type': 'application/json' }),
          },
        }).catch(() => {
          throw failed(call.locale);
        });
        if (!response.ok) throw await refusalOf(response, call.locale);
        return await read(response, () => {
          extended = true;
          extend();
        });
      } finally {
        if (!extended) clearTimeout(timer);
      }
    }

    /** A JSON answer of the contract, its paths resolved; anything else is a failure. */
    async function parse<Schema extends z.ZodType>(
      response: Response,
      schema: Schema,
      locale: Locale,
    ): Promise<z.output<Schema>> {
      try {
        return resolvePaths(app.url, schema.parse(await readJson(response)));
      } catch {
        throw failed(locale);
      }
    }

    const ask = <Schema extends z.ZodType>(request: AppRequest, schema: Schema) =>
      send(request, (response) => parse(response, schema, request.call.locale));

    const pathOf = (pattern: string, params: Record<string, string>) => fillPath(pattern, params);

    return {
      overview: (scope, call) =>
        ask(
          {
            scope,
            call,
            path: pathOf(APP_PROTOCOL_PATHS.settingsOverview, { scope }),
            timeoutMs: SETTINGS_OVERVIEW_TIMEOUT_MS,
          },
          SettingsOverviewSchema,
        ),

      page: (scope, page, call) =>
        ask(
          { scope, call, path: pathOf(APP_PROTOCOL_PATHS.settingsPage, { scope, page }) },
          SettingsPageSchema,
        ),

      save: (scope, page, call, patch) =>
        ask(
          {
            scope,
            call,
            method: 'PATCH',
            path: pathOf(APP_PROTOCOL_PATHS.settingsPage, { scope, page }),
            body: JSON.stringify(patch),
          },
          SettingsPageSchema,
        ),

      list: (scope, page, list, call, query) =>
        ask(
          {
            scope,
            call,
            path: pathOf(APP_PROTOCOL_PATHS.settingsList, { scope, page, list }),
            query: {
              [SETTINGS_PARAMS.query]: query.query,
              [SETTINGS_PARAMS.filter]: query.filter,
              [SETTINGS_PARAMS.cursor]: query.cursor,
            },
          },
          SettingsListPageSchema,
        ),

      reorder: (scope, page, list, call, items) =>
        ask(
          {
            scope,
            call,
            method: 'PUT',
            path: pathOf(APP_PROTOCOL_PATHS.settingsListOrder, { scope, page, list }),
            body: JSON.stringify({ items }),
          },
          SettingsPageSchema,
        ),

      async options(scope, page, field, call, query, form) {
        const { options } = await ask(
          {
            scope,
            call,
            path: pathOf(APP_PROTOCOL_PATHS.settingsOptions, { scope, page, field }),
            query: { [SETTINGS_PARAMS.query]: query, [SETTINGS_PARAMS.form]: form },
          },
          SettingsOptionsSchema,
        );
        return options;
      },

      act(scope, action, call, input, files, passwordChecked) {
        const sent = Object.entries(files);
        let body: string | FormData = JSON.stringify(input);
        if (sent.length) {
          const form = new FormData();
          form.set(SETTINGS_CALL_PART, body);
          for (const [field, file] of sent) form.set(settingsFilePart(field), file, file.name);
          body = form;
        }
        return send(
          {
            scope,
            call,
            method: 'POST',
            path: pathOf(APP_PROTOCOL_PATHS.settingsAction, { scope, action }),
            body,
            confirmed: passwordChecked ? action : undefined,
            timeoutMs: sent.length ? SETTINGS_FILE_TIMEOUT_MS : undefined,
          },
          async (response, extend) => {
            if (!isFile(response)) return parse(response, SettingsResultSchema, call.locale);
            extend();
            return downloadOf(response);
          },
        );
      },
    };
  }

  return { handlerFor };
}

export type SettingsGateway = ReturnType<typeof createSettingsGateway>;
