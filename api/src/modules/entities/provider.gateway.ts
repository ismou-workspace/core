import { ApiErrorBodySchema, appEndpoint, type ToolEffect } from '@ismou-workspace/contracts';
import type { z } from 'zod';

/**
 * What an app's answer may hold (a file's bytes, a picture) is shown, never run: inert, with no
 * script and an opaque origin, as the drive serves its files.
 */
const SANDBOX_POLICY = "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox";

const isJson = (contentType: string | null) =>
  contentType !== null && /^application\/(.+\+)?json\b/i.test(contentType);

/**
 * An app's answer passed on to the consumer: its status, its body and the `passed` headers,
 * under `nosniff`; anything but JSON also sandboxed. Browsers refuse to run their PDF viewer in a
 * sandboxed document: PDFs go without it.
 */
export function inertResponse(answer: Response, passed: readonly string[]): Response {
  const headers = new Headers({ 'x-content-type-options': 'nosniff' });
  for (const name of passed) {
    const value = answer.headers.get(name);
    if (value) headers.set(name, value);
  }
  // `fetch` decompresses a compressed answer (a proxy in front of the app) but keeps its
  // compressed length: the body passed on is longer.
  if (answer.headers.has('content-encoding')) headers.delete('content-length');
  const contentType = answer.headers.get('content-type');
  if (!isJson(contentType) && !contentType?.toLowerCase().startsWith('application/pdf')) {
    headers.set('content-security-policy', SANDBOX_POLICY);
  }
  return new Response(answer.body, { status: answer.status, headers });
}

/** A provider is part of a request: it answers within this delay, or not at all. */
const PROVIDER_REQUEST_TIMEOUT_MS = 10_000;
/** Bodies (a file uploaded, downloaded) take longer to go through. */
const PROVIDER_TRANSFER_TIMEOUT_MS = 120_000;

/** A provider could not be reached, refused, or answered off contract. */
export class ProviderRequestError extends Error {
  override readonly name = 'ProviderRequestError';
  /** The status the provider answered, if it answered. */
  readonly status: number | undefined;
  /** It did not answer in the delay it had. */
  readonly timedOut: boolean;
  /** A tool's first answer: what the person has to agree to before it runs. */
  readonly needs: ToolEffect | undefined;

  constructor(
    message: string,
    status?: number,
    { timedOut = false, needs }: { timedOut?: boolean; needs?: ToolEffect } = {},
  ) {
    super(message);
    this.status = status;
    this.timedOut = timedOut;
    this.needs = needs;
  }
}

/** What a consumer asks of a large answer (a video, a sound): one part of it. */
export interface RangeRequest {
  range?: string;
  ifRange?: string;
}

/** The body of a consumer's request, passed on unread. */
export interface PassedBody {
  bytes: ArrayBuffer;
  contentType: string | null;
}

export interface ProviderRequest {
  /** The provider's origin. */
  appUrl: string;
  /** A path of `APP_PROTOCOL_PATHS.providedEntit…`, filled. */
  path: string;
  /** Parameters passed on (`parent`, a list's range...). */
  query?: URLSearchParams;
  method: string;
  /** The access token the core minted for this call. */
  token: string;
  body?: PassedBody;
  /** The part of the answer asked for, passed on. */
  part?: RangeRequest;
  /** How long the provider has; the usual delay otherwise. */
  timeoutMs?: number;
  /** Ends the call: the consumer left. */
  signal?: AbortSignal;
  /** What the consumer accepts (an operation's answer); JSON otherwise. */
  accept?: string;
}

export interface ProviderGatewayOptions {
  fetch: typeof globalThis.fetch;
}

/** The core calling a provider, with the token it minted for that one call. */
export function createProviderGateway({ fetch }: ProviderGatewayOptions) {
  /** The provider's answer, when it is a success; a `ProviderRequestError` otherwise. */
  async function send(request: ProviderRequest, timeoutMs: number): Promise<Response> {
    const { appUrl, path, query, method, token, body, accept, part, signal } = request;
    const search = query?.toString();
    const headers = new Headers({
      accept: accept ?? 'application/json',
      authorization: `Bearer ${token}`,
    });
    if (body?.contentType) headers.set('content-type', body.contentType);
    if (part?.range) {
      headers.set('range', part.range);
      // A part of a compressed answer can't be passed on as it is.
      headers.set('accept-encoding', 'identity');
      if (part.ifRange) headers.set('if-range', part.ifRange);
    }
    const timeout = AbortSignal.timeout(request.timeoutMs ?? timeoutMs);
    let response: Response;
    try {
      response = await fetch(appEndpoint(appUrl, search ? `${path}?${search}` : path), {
        method,
        headers,
        body: body?.bytes,
        redirect: 'error',
        signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
      });
    } catch {
      throw new ProviderRequestError(`The provider did not answer at ${appUrl}.`, undefined, {
        timedOut: timeout.aborted,
      });
    }
    // A part asked past the end: the provider's answer is the consumer's.
    if (part?.range && response.status === 416) return response;
    if (!response.ok) {
      const refusal = ApiErrorBodySchema.safeParse(await response.json().catch(() => undefined));
      throw new ProviderRequestError(
        refusal.success ? refusal.data.error.message : `The provider refused (${response.status}).`,
        response.status,
        { needs: refusal.data?.error.needs },
      );
    }
    return response;
  }

  const timeoutOf = (request: ProviderRequest) =>
    request.body ? PROVIDER_TRANSFER_TIMEOUT_MS : PROVIDER_REQUEST_TIMEOUT_MS;

  return {
    /** Sends the request and parses its answer against `schema`. */
    async json<Schema extends z.ZodType>(
      request: ProviderRequest,
      schema: Schema,
    ): Promise<z.output<Schema>> {
      const response = await send(request, timeoutOf(request));
      const parsed = schema.safeParse(await response.json().catch(() => undefined));
      if (!parsed.success) throw new ProviderRequestError('The provider answered off contract.');
      return parsed.data;
    },

    /** Sends a request expecting no answer (a deletion). */
    async empty(request: ProviderRequest): Promise<void> {
      const response = await send(request, timeoutOf(request));
      await response.body?.cancel();
    },

    /** Sends a request whose answer goes back as it is (an operation of the type). */
    raw(request: ProviderRequest): Promise<Response> {
      return send(request, PROVIDER_TRANSFER_TIMEOUT_MS);
    },
  };
}

export type ProviderGateway = ReturnType<typeof createProviderGateway>;
