import type { AccountPreferences } from '@ismou-workspace/contracts';
import { PushSubscriptionInputSchema } from '@ismou-workspace/core-contracts';
import { useEffect, useState } from 'react';
import { fetchPushKey, savePushSubscription } from './push.api';

type Level = AccountPreferences['notifications'];

/** Its scope is `/push/`: it controls no page. */
const WORKER = '/push/worker.js';

const supported = () => 'Notification' in window && 'serviceWorker' in navigator;

/** `pushManager.subscribe` needs a running worker, and `ready` never settles for this scope. */
function activated(registration: ServiceWorkerRegistration) {
  const worker = registration.installing ?? registration.waiting;
  if (registration.active || !worker) return Promise.resolve();
  return new Promise<void>((resolve) => {
    worker.addEventListener('statechange', () => {
      if (worker.state === 'activated') resolve();
    });
  });
}

async function subscribe() {
  const registration = await navigator.serviceWorker.register(WORKER);
  await activated(registration);
  const { key } = await fetchPushKey();
  const ask = () =>
    registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  const subscription = await ask().catch(async (error) => {
    // One made with another key (a restored server) has to go first.
    const earlier = await registration.pushManager.getSubscription();
    if (!earlier) throw error;
    await earlier.unsubscribe();
    return ask();
  });
  await savePushSubscription(PushSubscriptionInputSchema.parse(subscription.toJSON()));
}

/** A push that can't be set up leaves the toasts of open pages, and is tried again next time. */
const trySubscribing = () =>
  subscribe().catch((error) => console.warn('No push notifications here', error));

/**
 * Where this browser was already allowed, it is told again which session it belongs to: the
 * server forgets it when the session ends. Never asks anything.
 */
export function usePushSync(level: Level) {
  useEffect(() => {
    if (level !== 'none' && supported() && Notification.permission === 'granted') {
      void trySubscribing();
    }
  }, [level]);
}

/**
 * Asking the browser, on the click that picks a level: never before, and browsers refuse to be
 * asked without one.
 */
export function usePushPermission(level: Level) {
  const [permission, setPermission] = useState(() =>
    supported() ? Notification.permission : undefined,
  );
  const picked = (next: Level) => {
    if (next === 'none' || !supported()) return;
    void Notification.requestPermission().then((answer) => {
      setPermission(answer);
      if (answer === 'granted') void trySubscribing();
    });
  };
  return { blocked: level !== 'none' && permission === 'denied', picked };
}
