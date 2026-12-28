import { createHash, randomBytes } from 'node:crypto';
import { CORE_PROTOCOL_PATHS, fillPath } from '@ismou-workspace/contracts';
import {
  CORE_INTERACTION_PATHS,
  type ConsentDecisionResult,
  type ConsentRequest,
  type NativeClientManifest,
} from '@ismou-workspace/core-contracts';
import type { TestBrowser } from '@ismou-workspace/test-kit';
import { expect } from 'vitest';
import type { TestCore } from './test-core';

export const REDIRECT_URI = 'net.ismou.test:/oauth';

export const MANIFEST: NativeClientManifest = {
  kind: 'native',
  id: 'ismou-mobile',
  name: 'Ismou mobile',
  permissions: ['directory:read', 'notes.note:read'],
  redirectUris: [REDIRECT_URI],
};

export interface Tokens {
  access_token: string;
  refresh_token: string;
  scope: string;
}

export const oidcUrl = (core: TestCore, path: string) =>
  core.api(`${CORE_PROTOCOL_PATHS.oidcIssuer}${path}`);

export const postForm = (url: string, fields: Record<string, string>) =>
  fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(fields),
  });

export const refreshNative = (core: TestCore, clientId: string, refreshToken: string) =>
  postForm(oidcUrl(core, '/token'), {
    grant_type: 'refresh_token',
    client_id: clientId,
    refresh_token: refreshToken,
  });

export interface NativeSignInOptions {
  scope?: string;
  /** Reads what the consent page shows. */
  inspect?: boolean;
  /** What the client calls its device (the `device` parameter). */
  device?: string;
}

/**
 * Signs the browser's account in as the device does (RFC 8252): a pushed request with PKCE, the
 * browser through sign-in and consent, back to the private-use redirect URI, then the code
 * exchanged without client authentication.
 */
export async function signInNativeClient(
  core: TestCore,
  browser: TestBrowser,
  clientId: string,
  {
    scope = 'openid offline_access directory:read notes.note:read',
    inspect = false,
    device,
  }: NativeSignInOptions = {},
) {
  const verifier = randomBytes(32).toString('base64url');
  const pushed = await postForm(oidcUrl(core, '/request'), {
    client_id: clientId,
    response_type: 'code',
    redirect_uri: REDIRECT_URI,
    scope,
    prompt: 'consent',
    state: 'state-1',
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
    ...(device !== undefined && { device }),
  });
  expect(pushed.status).toBe(201);
  const { request_uri } = (await pushed.json()) as { request_uri: string };

  let url = `${oidcUrl(core, '/auth')}?${new URLSearchParams({ client_id: clientId, request_uri })}`;
  let consent: ConsentRequest | undefined;
  for (let hops = 0; !url.startsWith(REDIRECT_URI); hops++) {
    if (hops > 15) throw new Error('Never sent back to the device.');
    const uid = new URL(url).pathname.match(/^\/consent\/([^/]+)$/)?.[1];
    if (uid) {
      if (inspect) {
        const asked = await browser.request(
          core.api(fillPath(CORE_INTERACTION_PATHS.consentRequest, { uid })),
        );
        consent = (await asked.json()) as ConsentRequest;
      }
      const decision = await browser.request(
        core.api(fillPath(CORE_INTERACTION_PATHS.consent, { uid })),
        { method: 'POST' },
      );
      url = ((await decision.json()) as ConsentDecisionResult).redirectTo;
      continue;
    }
    const response = await browser.request(url);
    const location = response.headers.get('location');
    if (!location) throw new Error(`Stopped at ${url} (${response.status}).`);
    url = new URL(location, url).href;
  }
  const code = new URL(url).searchParams.get('code');
  if (!code) throw new Error(`No code in ${url}.`);
  const exchanged = await postForm(oidcUrl(core, '/token'), {
    grant_type: 'authorization_code',
    client_id: clientId,
    code,
    redirect_uri: REDIRECT_URI,
    code_verifier: verifier,
  });
  expect(exchanged.status).toBe(200);
  return { tokens: (await exchanged.json()) as Tokens, consent };
}
