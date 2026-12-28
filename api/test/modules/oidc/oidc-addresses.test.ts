import { CORE_PROTOCOL_PATHS } from '@ismou-workspace/contracts';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { startTestCore, type TestCore } from '../../support/test-core';

let core: TestCore;

beforeEach(async () => {
  // Its public URL names `localhost`; the requests below reach it at 127.0.0.1.
  core = await startTestCore({ localhost: true });
});

afterEach(async () => {
  await core.close();
});

const discovery = async (url: string, headers: Record<string, string> = {}) =>
  (await (
    await fetch(`${url}${CORE_PROTOCOL_PATHS.oidcIssuer}/.well-known/openid-configuration`, {
      headers,
    })
  ).json()) as { issuer: string; token_endpoint: string; authorization_endpoint: string };

describe("the authorization server's addresses", () => {
  it('are the public ones, whatever address a request came through', async () => {
    const internal = core.url.replace('localhost', '127.0.0.1');
    // An installed app, on the loopback interface; a TLS proxy forwarding as another host.
    for (const answer of [
      await discovery(internal),
      await discovery(internal, {
        'x-forwarded-proto': 'https',
        'x-forwarded-host': 'elsewhere.example.com',
      }),
    ]) {
      expect(answer.issuer).toBe(`${core.url}${CORE_PROTOCOL_PATHS.oidcIssuer}`);
      expect(answer.token_endpoint).toBe(`${core.url}${CORE_PROTOCOL_PATHS.oidcIssuer}/token`);
      expect(answer.authorization_endpoint.startsWith(`${core.url}/`)).toBe(true);
    }
  });
});
