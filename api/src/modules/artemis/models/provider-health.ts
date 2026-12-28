/*
 * Whether a provider answers. Two answers in a row failing on the network, a server error, a
 * refused key or unpaid credit put it down; it is then asked for its models until it answers.
 */

const FAILURES_TO_DOWN = 2;
const PROBE_INTERVAL_MS = 60_000;

/** Whether a failure says the provider doesn't answer, not that a request was wrong. */
export const isOutage = (status: number | undefined) =>
  status === undefined || status === 401 || status === 402 || status >= 500;

export interface ProviderHealthOptions {
  /** Lists the provider's models: rejects while it doesn't answer. */
  probe(providerId: string): Promise<unknown>;
  /** A provider went down, or came back. */
  onChange(): void;
  intervalMs?: number;
}

export function createProviderHealth({
  probe,
  onChange,
  intervalMs = PROBE_INTERVAL_MS,
}: ProviderHealthOptions) {
  const failures = new Map<string, number>();
  const probing = new Map<string, NodeJS.Timeout>();

  function recovered(providerId: string): void {
    failures.delete(providerId);
    const timer = probing.get(providerId);
    if (!timer) return;
    clearInterval(timer);
    probing.delete(providerId);
    onChange();
  }

  return {
    succeeded: recovered,

    failed(providerId: string, status: number | undefined): void {
      if (!isOutage(status)) return;
      const count = (failures.get(providerId) ?? 0) + 1;
      failures.set(providerId, count);
      if (count < FAILURES_TO_DOWN || probing.has(providerId)) return;
      const timer = setInterval(() => {
        probe(providerId).then(
          () => recovered(providerId),
          () => {},
        );
      }, intervalMs);
      timer.unref();
      probing.set(providerId, timer);
      onChange();
    },

    isDown: (providerId: string) => probing.has(providerId),

    stop(): void {
      for (const timer of probing.values()) clearInterval(timer);
      probing.clear();
    },
  };
}

export type ProviderHealth = ReturnType<typeof createProviderHealth>;
