import { createHttpOnlyCookie } from '@ismou-workspace/server-kit';
import { BROWSER_SESSION_TTL_MS } from './browser-session.service';

export interface CoreCookiesOptions {
  /** `true` when the core is served over https. */
  secure: boolean;
}

/** Cookies set by the core itself (oidc-provider names its own). */
export function createCoreCookies({ secure }: CoreCookiesOptions) {
  return {
    /** Opaque token of the browser session. */
    session: createHttpOnlyCookie({
      owner: 'core',
      purpose: 'session',
      secure,
      ttlMs: BROWSER_SESSION_TTL_MS,
    }),
  };
}

export type CoreCookies = ReturnType<typeof createCoreCookies>;
