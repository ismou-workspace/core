import {
  APP_PROTOCOL_PATHS,
  type AppManifest,
  AppManifestSchema,
  appEndpoint,
  type Locale,
  MAX_ENTITY_BODY_BYTES,
  SECURITY_EVENT_CONTENT_TYPE,
} from '@ismou-workspace/contracts';
import { HTTPException } from 'hono/http-exception';

const APP_REQUEST_TIMEOUT_MS = 10_000;
/** A template is a file: it may take longer to come than a manifest. */
const TEMPLATE_TIMEOUT_MS = 30_000;
/** The largest template the core passes on: no larger than a file the drive accepts. */
export const MAX_TEMPLATE_BYTES = MAX_ENTITY_BODY_BYTES;

/** The largest icon the core keeps a copy of. */
export const MAX_APP_ICON_BYTES = 256 * 1024;
/** The icons the core keeps: SVG documents and pictures browsers show. */
const APP_ICON_TYPES: readonly string[] = [
  'image/svg+xml',
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/avif',
];

/** The app's icon, as it serves it. */
export interface AppIcon {
  bytes: Uint8Array<ArrayBuffer>;
  /** One of the accepted types, without parameters (`image/svg+xml`). */
  contentType: string;
}

/** A template, as the app serves it. */
export interface AppTemplate {
  bytes: Uint8Array<ArrayBuffer>;
  /** The app's `content-type`, if it says one. */
  contentType: string | null;
}

export interface AppGatewayOptions {
  fetch: typeof globalThis.fetch;
  /** The largest template passed on (`MAX_TEMPLATE_BYTES`). */
  maxTemplateBytes?: number;
}

/** The whole body, or a 502 once it goes past `limit` bytes (read no further). */
async function readLimited(
  response: Response,
  limit: number,
  what = 'template',
): Promise<Uint8Array<ArrayBuffer>> {
  const tooLarge = () => new HTTPException(502, { message: `The app serves too large a ${what}.` });
  const declared = Number(response.headers.get('content-length'));
  if (declared > limit) {
    await response.body?.cancel();
    throw tooLarge();
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = response.body?.getReader();
  try {
    while (reader) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        throw tooLarge();
      }
      chunks.push(value);
    }
  } catch (error) {
    if (error instanceof HTTPException) throw error;
    throw new HTTPException(502, { message: `The app did not finish serving its ${what}.` });
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

/** The core talking to an app at its conventional endpoints (providers aside). */
export function createAppGateway({
  fetch,
  maxTemplateBytes = MAX_TEMPLATE_BYTES,
}: AppGatewayOptions) {
  async function request(
    url: string,
    init: RequestInit = {},
    timeoutMs = APP_REQUEST_TIMEOUT_MS,
  ): Promise<Response> {
    try {
      return await fetch(url, {
        ...init,
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      throw new HTTPException(502, { message: `The app did not answer at ${url}.` });
    }
  }

  return {
    /** The manifest the app serves now, to compare with the one an administrator pasted. */
    async fetchManifest(appUrl: string): Promise<AppManifest> {
      const response = await request(appEndpoint(appUrl, APP_PROTOCOL_PATHS.manifest));
      if (!response.ok) {
        throw new HTTPException(502, {
          message: `The app manifest is unavailable (${response.status}).`,
        });
      }
      const manifest = AppManifestSchema.safeParse(await response.json().catch(() => null));
      if (!manifest.success) {
        throw new HTTPException(502, { message: 'The app serves an invalid manifest.' });
      }
      return manifest.data;
    },

    /**
     * The icon the app serves now (`APP_PROTOCOL_PATHS.icon`), for the core's copy: an SVG or a
     * picture of at most `MAX_APP_ICON_BYTES`, no redirect followed; anything else is a 502.
     */
    async fetchIcon(appUrl: string): Promise<AppIcon> {
      const response = await request(appEndpoint(appUrl, APP_PROTOCOL_PATHS.icon));
      if (!response.ok) {
        await response.body?.cancel();
        throw new HTTPException(502, {
          message: `The app did not serve its icon (${response.status}).`,
        });
      }
      const contentType =
        response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() ?? '';
      if (!APP_ICON_TYPES.includes(contentType)) {
        await response.body?.cancel();
        throw new HTTPException(502, {
          message: `The app serves its icon as ${contentType || 'no type'}, not an image.`,
        });
      }
      const bytes = await readLimited(response, MAX_APP_ICON_BYTES, 'icon');
      if (contentType === 'image/svg+xml' && !new TextDecoder().decode(bytes).includes('<svg')) {
        throw new HTTPException(502, { message: 'The app serves an icon that is no SVG.' });
      }
      return { bytes, contentType };
    },

    /** Pushes a signed Security Event Token (RFC 8935). Throws unless the app accepted it. */
    async pushSecurityEvent(appUrl: string, token: string): Promise<void> {
      const response = await request(appEndpoint(appUrl, APP_PROTOCOL_PATHS.events), {
        method: 'POST',
        headers: { 'content-type': SECURITY_EVENT_CONTENT_TYPE, accept: 'application/json' },
        body: token,
      });
      if (!response.ok) {
        throw new HTTPException(502, {
          message: `The app refused a security event (${response.status}).`,
        });
      }
    },

    /**
     * The template at `path` (from the app's root, as its manifest declares it), in `locale` when
     * given (`?locale=`: the app may serve one per language). Server to server, no redirect
     * followed, at most `maxTemplateBytes`; anything else is a 502.
     */
    async fetchTemplate(
      appUrl: string,
      path: string,
      locale: Locale | undefined,
    ): Promise<AppTemplate> {
      const url = new URL(appEndpoint(appUrl, path));
      if (locale) url.searchParams.set('locale', locale);
      const response = await request(url.toString(), {}, TEMPLATE_TIMEOUT_MS);
      if (!response.ok) {
        await response.body?.cancel();
        throw new HTTPException(502, {
          message: `The app did not serve its template (${response.status}).`,
        });
      }
      return {
        bytes: await readLimited(response, maxTemplateBytes),
        contentType: response.headers.get('content-type'),
      };
    },
  };
}

export type AppGateway = ReturnType<typeof createAppGateway>;
