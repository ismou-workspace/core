import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

/** The worker as served, run over a stand-in for its global scope. */
function worker() {
  const listeners = new Map<string, (event: unknown) => void>();
  const self = {
    addEventListener: (type: string, listener: (event: unknown) => void) =>
      listeners.set(type, listener),
    skipWaiting: vi.fn(),
    registration: { showNotification: vi.fn(async () => {}) },
    clients: { openWindow: vi.fn(async () => null) },
  };
  const source = readFileSync(`${process.cwd()}/public/push/worker.js`, 'utf8');
  new Function('self', source)(self);
  const fire = (type: string, event: object) =>
    listeners.get(type)?.({ waitUntil: () => {}, ...event });
  return { self, fire, listeners };
}

describe('the push worker', () => {
  it('shows what is pushed and opens its address on a click', () => {
    const { self, fire } = worker();
    const message = {
      title: 'New mail',
      body: 'From Ada',
      url: 'http://mail.test/1',
      tag: 'mail-1',
      iconUrl: 'http://core.test/icon.png',
    };
    fire('push', { data: { json: () => message } });
    expect(self.registration.showNotification).toHaveBeenCalledWith('New mail', {
      body: 'From Ada',
      icon: message.iconUrl,
      tag: 'mail-1',
      data: { url: message.url },
    });

    const close = vi.fn();
    fire('notificationclick', { notification: { close, data: { url: message.url } } });
    expect(close).toHaveBeenCalled();
    expect(self.clients.openWindow).toHaveBeenCalledWith(message.url);
  });

  it('caches nothing', () => {
    expect([...worker().listeners.keys()]).not.toContain('fetch');
  });
});
