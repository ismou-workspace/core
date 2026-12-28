import { appTransport } from '@ismou-workspace/app-client';
import {
  CORE_SETTINGS_PATHS,
  fillPath,
  SETTINGS_CALL_PART,
  SETTINGS_PARAMS,
  type SettingsActionCall,
  SettingsAppListSchema,
  SettingsListPageSchema,
  SettingsOptionsSchema,
  SettingsPageSchema,
  type SettingsPatch,
  SettingsResultSchema,
  type SettingsScope,
  settingsFilePart,
} from '@ismou-workspace/contracts';
import { ApiError, fetchJson, readApiError } from '@ismou-workspace/web-kit';
import { z } from 'zod';

/*
 * The core makes an app's paths absolute on its origin before they reach the browser, where the
 * contracts' schemas expect paths: they are set aside while an answer is checked, then put back.
 */
const PATH_KEYS = new Set(['path', 'image', 'open']);
const SET_ASIDE = '/_resolved/';

function swap(value: unknown, change: (text: string) => string, key = ''): unknown {
  if (typeof value === 'string') return PATH_KEYS.has(key) ? change(value) : value;
  if (Array.isArray(value)) return value.map((one) => swap(one, change));
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(
    Object.entries(value).map(([name, held]) => [name, swap(held, change, name)]),
  );
}

export function resolved<Schema extends z.ZodType>(schema: Schema) {
  const urls: string[] = [];
  const aside = (text: string) =>
    /^https?:\/\//.test(text) ? `${SET_ASIDE}${urls.push(text) - 1}` : text;
  const back = (text: string) =>
    text.startsWith(SET_ASIDE) ? (urls[Number(text.slice(SET_ASIDE.length))] ?? text) : text;
  return z
    .preprocess((answer) => swap(answer, aside), schema)
    .transform((answer) => swap(answer, back) as z.output<Schema>);
}

/** Whose settings: an app's (or `core`'s, or `artemis`'s), for one scope. */
export interface SettingsTarget {
  appId: string;
  scope: SettingsScope;
}

function withQuery(path: string, query: Record<string, string | undefined>): string {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (value !== undefined && value !== '') params.set(name, value);
  }
  const text = params.toString();
  return text ? `${path}?${text}` : path;
}

export function fetchSettingsIndex(signal?: AbortSignal) {
  return fetchJson(CORE_SETTINGS_PATHS.index, SettingsAppListSchema, { signal });
}

export function fetchSettingsPage(
  { appId, scope }: SettingsTarget,
  page: string,
  of: string | undefined,
  signal?: AbortSignal,
) {
  const path = fillPath(CORE_SETTINGS_PATHS.page, { appId, scope, page });
  return fetchJson(withQuery(path, { [SETTINGS_PARAMS.of]: of }), resolved(SettingsPageSchema), {
    signal,
  });
}

export function saveSettings(
  { appId, scope }: SettingsTarget,
  page: string,
  of: string | undefined,
  patch: SettingsPatch,
) {
  const path = fillPath(CORE_SETTINGS_PATHS.page, { appId, scope, page });
  return fetchJson(withQuery(path, { [SETTINGS_PARAMS.of]: of }), resolved(SettingsPageSchema), {
    method: 'PATCH',
    body: patch,
  });
}

export function fetchSettingsList(
  { appId, scope }: SettingsTarget,
  page: string,
  list: string,
  of: string | undefined,
  query: { query?: string; filter?: string; cursor?: string | undefined },
  signal?: AbortSignal,
) {
  const path = fillPath(CORE_SETTINGS_PATHS.list, { appId, scope, page, list });
  return fetchJson(
    withQuery(path, {
      [SETTINGS_PARAMS.of]: of,
      [SETTINGS_PARAMS.query]: query.query,
      [SETTINGS_PARAMS.filter]: query.filter,
      [SETTINGS_PARAMS.cursor]: query.cursor,
    }),
    resolved(SettingsListPageSchema),
    { signal },
  );
}

export function reorderSettingsList(
  { appId, scope }: SettingsTarget,
  page: string,
  list: string,
  of: string | undefined,
  items: string[],
) {
  const path = fillPath(CORE_SETTINGS_PATHS.listOrder, { appId, scope, page, list });
  return fetchJson(withQuery(path, { [SETTINGS_PARAMS.of]: of }), resolved(SettingsPageSchema), {
    method: 'PUT',
    body: { items },
  });
}

export function fetchSettingsOptions(
  { appId, scope }: SettingsTarget,
  page: string,
  field: string,
  of: string | undefined,
  query: string,
  form: string | undefined,
  signal?: AbortSignal,
) {
  const path = fillPath(CORE_SETTINGS_PATHS.options, { appId, scope, page, field });
  return fetchJson(
    withQuery(path, {
      [SETTINGS_PARAMS.of]: of,
      [SETTINGS_PARAMS.query]: query,
      [SETTINGS_PARAMS.form]: form,
    }),
    resolved(SettingsOptionsSchema),
    { signal },
  );
}

/** Ten wrong passwords: nothing is checked for a while. */
export class TooManyTriesError extends ApiError {
  readonly minutes: number;

  constructor(message: string, seconds: number) {
    super(429, message);
    this.minutes = Math.max(1, Math.ceil(seconds / 60));
  }
}

export type ActionAnswer =
  | { result: z.output<typeof SettingsResultSchema> }
  | { file: Blob; name: string | undefined };

const fileName = (disposition: string | null) => {
  if (!disposition) return undefined;
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition)?.[1];
  if (encoded) return decodeURIComponent(encoded);
  return /filename="?([^";]+)"?/i.exec(disposition)?.[1];
};

/** Runs an action: JSON, or with files a form. A download answers the file. */
export async function runSettingsAction(
  { appId, scope }: SettingsTarget,
  action: string,
  of: string | undefined,
  call: SettingsActionCall & { password?: string | undefined },
  files: Record<string, File> = {},
): Promise<ActionAnswer> {
  const path = withQuery(fillPath(CORE_SETTINGS_PATHS.action, { appId, scope, action }), {
    [SETTINGS_PARAMS.of]: of,
  });
  const headers = new Headers({ Accept: 'application/json' });
  let body: string | FormData = JSON.stringify(call);
  const sent = Object.entries(files);
  if (sent.length) {
    const form = new FormData();
    form.set(SETTINGS_CALL_PART, body);
    for (const [field, file] of sent) form.set(settingsFilePart(field), file, file.name);
    body = form;
  } else {
    headers.set('Content-Type', 'application/json');
  }
  const response = await appTransport().fetch(path, { method: 'POST', headers, body });
  if (!response.ok) {
    const error = await readApiError(response);
    if (response.status === 429) {
      throw new TooManyTriesError(error.message, Number(response.headers.get('retry-after')) || 60);
    }
    throw error;
  }
  const type = response.headers.get('content-type') ?? '';
  if (response.headers.has('content-disposition') || !type.includes('application/json')) {
    return {
      file: await response.blob(),
      name: fileName(response.headers.get('content-disposition')),
    };
  }
  return { result: resolved(SettingsResultSchema).parse(await response.json()) };
}
