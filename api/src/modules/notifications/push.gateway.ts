import type { SecretBox } from '@ismou-workspace/server-kit';
import { Agent, fetch as undiciFetch } from 'undici';
import { generateRequestDetails, generateVAPIDKeys } from 'web-push';
import { z } from 'zod';
import { publicLookup, publicUrl } from '../artemis/web/public-web.gateway';
import type { InstanceSettingRepository } from '../settings/instance-setting.repository';
import type { PushSubscriptionRecord } from './push-subscription.repository';

const PUSH_TIMEOUT_MS = 10_000;

/** What a browser's worker shows. */
export interface PushMessage {
  title: string;
  body: string;
  /** Where a click goes. */
  url: string;
  tag: string | null;
  iconUrl: string;
}

export type PushFetch = (
  url: string,
  init: {
    method: string;
    headers: Record<string, string>;
    body: Uint8Array;
    redirect: 'manual';
    signal: AbortSignal;
  },
) => Promise<{ status: number; body: { cancel(): Promise<void> } | null }>;

export interface PushGatewayOptions {
  settings: Pick<InstanceSettingRepository, 'webPushKeys' | 'setWebPushKeys'>;
  secrets: SecretBox;
  coreUrl: string;
  /** Outbound HTTP (tests). Defaults to undici's, on a connection that checks every address. */
  fetch?: PushFetch;
}

const VapidKeysSchema = z.object({ publicKey: z.string(), privateKey: z.string() });

/**
 * Web Push: the core's messages to browsers, through the push service each one named. An
 * endpoint is an address a browser gave: public https only, checked as it resolves, and no
 * redirect.
 */
export function createPushGateway({ settings, secrets, coreUrl, fetch }: PushGatewayOptions) {
  const dispatcher = new Agent({ connect: { lookup: publicLookup } });
  const send: PushFetch = fetch ?? ((url, init) => undiciFetch(url, { ...init, dispatcher }));
  // Push services want an https or mailto subject: the core's public address, as https.
  const subject = new URL(coreUrl);
  subject.protocol = 'https:';

  /** The keys signing the messages: made once, kept sealed. */
  function keys() {
    const sealed = settings.webPushKeys();
    const opened = sealed === undefined ? undefined : secrets.open(sealed);
    if (opened !== undefined) return VapidKeysSchema.parse(JSON.parse(opened));
    const made = generateVAPIDKeys();
    settings.setWebPushKeys(secrets.seal(JSON.stringify(made)));
    return made;
  }

  return {
    /** What a browser subscribes with. */
    publicKey: () => keys().publicKey,

    /** `gone`: the browser no longer takes messages there. */
    async send(
      { endpoint, p256dh, auth }: PushSubscriptionRecord,
      message: PushMessage,
      urgency: 'normal' | 'high',
    ): Promise<'sent' | 'gone' | 'failed'> {
      if (new URL(endpoint).protocol !== 'https:') return 'failed';
      // An address written as such is refused here; a name, as it resolves.
      publicUrl(endpoint);
      const request = generateRequestDetails(
        { endpoint, keys: { p256dh, auth } },
        JSON.stringify(message),
        { vapidDetails: { subject: subject.href, ...keys() }, urgency },
      );
      const response = await send(request.endpoint, {
        method: request.method,
        headers: Object.fromEntries(
          Object.entries(request.headers).map(([name, value]) => [name, String(value)]),
        ),
        body: request.body as Uint8Array,
        redirect: 'manual',
        signal: AbortSignal.timeout(PUSH_TIMEOUT_MS),
      });
      await response.body?.cancel();
      if (response.status === 404 || response.status === 410) return 'gone';
      return response.status >= 200 && response.status < 300 ? 'sent' : 'failed';
    },
  };
}

export type PushGateway = ReturnType<typeof createPushGateway>;
