import { createDecipheriv, createECDH, createHmac, randomBytes } from 'node:crypto';
import type { PushFetch } from '../../src/modules/notifications/push.gateway';

/*
 * A push service and the browsers subscribed to it, in one: each browser holds its own keys and
 * reads what the service was given for it, as RFC 8291 says.
 */

const hmac = (key: Buffer, data: Buffer | string) =>
  createHmac('sha256', key).update(data).digest();

export interface PushedMessage {
  endpoint: string;
  headers: Record<string, string>;
  payload: Record<string, unknown>;
}

export function createPushService() {
  const browsers = new Map<string, ReturnType<typeof createBrowser>>();
  const received: PushedMessage[] = [];
  /** By endpoint: what the service answers instead of 201. */
  const answers = new Map<string, number>();

  function createBrowser(endpoint: string) {
    const ecdh = createECDH('prime256v1');
    const publicKey = ecdh.generateKeys();
    const auth = randomBytes(16);
    return {
      /** What its `PushManager` gives the page. */
      subscription: {
        endpoint,
        keys: { p256dh: publicKey.toString('base64url'), auth: auth.toString('base64url') },
      },
      decrypt(body: Buffer): Record<string, unknown> {
        const salt = body.subarray(0, 16);
        const idLength = body.readUInt8(20);
        const serverKey = body.subarray(21, 21 + idLength);
        const encrypted = body.subarray(21 + idLength);
        const shared = ecdh.computeSecret(serverKey);
        const info = Buffer.concat([Buffer.from('WebPush: info\0'), publicKey, serverKey, one]);
        const material = hmac(hmac(auth, shared), info);
        const pseudoRandom = hmac(salt, material);
        const derive = (label: string, length: number) =>
          hmac(pseudoRandom, Buffer.concat([Buffer.from(`${label}\0`), one])).subarray(0, length);
        const decipher = createDecipheriv(
          'aes-128-gcm',
          derive('Content-Encoding: aes128gcm', 16),
          derive('Content-Encoding: nonce', 12),
        );
        decipher.setAuthTag(encrypted.subarray(-16));
        const plain = Buffer.concat([
          decipher.update(encrypted.subarray(0, -16)),
          decipher.final(),
        ]);
        // The record ends with its delimiter, then padding.
        return JSON.parse(plain.subarray(0, plain.lastIndexOf(2)).toString());
      },
    };
  }

  const fetch: PushFetch = async (url, { headers, body }) => {
    const browser = browsers.get(url);
    const status = answers.get(url) ?? (browser ? 201 : 404);
    if (browser && status === 201) {
      received.push({ endpoint: url, headers, payload: browser.decrypt(Buffer.from(body)) });
    }
    return { status, body: null };
  };

  return {
    fetch,
    received,
    answers,
    /** A browser that may receive at `name`. */
    browser(name: string) {
      const endpoint = `https://push.example.com/${name}`;
      const browser = createBrowser(endpoint);
      browsers.set(endpoint, browser);
      return browser;
    },
  };
}

const one = Buffer.from([1]);
