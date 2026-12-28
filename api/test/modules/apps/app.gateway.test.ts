import { HTTPException } from 'hono/http-exception';
import { describe, expect, it, vi } from 'vitest';
import { createAppGateway } from '../../../src/modules/apps/app.gateway';

const APP_URL = 'https://office.example.com';

/** A gateway whose app answers `answer` to every request, recorded. */
function gatewayAnswering(answer: () => Response | Promise<Response>, maxTemplateBytes = 16) {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => answer());
  return { fetch, gateway: createAppGateway({ fetch, maxTemplateBytes }) };
}

/** A body sent in chunks, with no length announced. */
const chunked = (...chunks: string[]) =>
  new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk));
      controller.close();
    },
  });

const statusOf = async (promise: Promise<unknown>) => {
  const error = await promise.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  return error instanceof HTTPException ? error.status : undefined;
};

describe('fetching a template', () => {
  it('asks the app at its path, in the locale given, following no redirect', async () => {
    const { fetch, gateway } = gatewayAnswering(
      () => new Response('blank', { headers: { 'content-type': 'text/plain' } }),
    );

    const template = await gateway.fetchTemplate(APP_URL, '/templates/blank.txt', 'fr');
    const english = await gateway.fetchTemplate(APP_URL, '/templates/blank.txt', undefined);

    expect(new TextDecoder().decode(template.bytes)).toBe('blank');
    expect(template.contentType).toBe('text/plain');
    expect(english.bytes.byteLength).toBe(5);
    const [[url, init], [englishUrl]] = fetch.mock.calls as [[string, RequestInit], [string]];
    expect(url).toBe(`${APP_URL}/templates/blank.txt?locale=fr`);
    expect(englishUrl).toBe(`${APP_URL}/templates/blank.txt`);
    expect(init.redirect).toBe('error');
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('refuses a template larger than the limit, announced or not', async () => {
    const announced = gatewayAnswering(
      () => new Response('x'.repeat(17), { headers: { 'content-length': '17' } }),
    );
    const streamed = gatewayAnswering(() => new Response(chunked('x'.repeat(10), 'x'.repeat(10))));
    const fitting = gatewayAnswering(() => new Response(chunked('x'.repeat(8), 'x'.repeat(8))));

    expect(await statusOf(announced.gateway.fetchTemplate(APP_URL, '/t', undefined))).toBe(502);
    expect(await statusOf(streamed.gateway.fetchTemplate(APP_URL, '/t', undefined))).toBe(502);
    const template = await fitting.gateway.fetchTemplate(APP_URL, '/t', undefined);
    expect(template.bytes.byteLength).toBe(16);
    expect(template.contentType).toBeNull();
  });

  it('is a 502 when the app refuses, redirects or does not answer', async () => {
    const refusing = gatewayAnswering(() => new Response(null, { status: 404 }));
    const unreachable = gatewayAnswering(() => Promise.reject(new TypeError('fetch failed')));

    expect(await statusOf(refusing.gateway.fetchTemplate(APP_URL, '/t', undefined))).toBe(502);
    // `redirect: 'error'` makes fetch reject a redirect.
    expect(await statusOf(unreachable.gateway.fetchTemplate(APP_URL, '/t', undefined))).toBe(502);
  });
});
