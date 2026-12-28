/**
 * jsdom has no canvas, so the mascot's renderer (`open-bot-avatar/dom`, used by `@ismou-workspace/ui`)
 * is replaced by this inert stand-in through an alias in `vitest.config.ts`.
 */
export function mountAvatar(host: HTMLElement, _options: Record<string, unknown>) {
  host.dataset.mounted = 'true';
  return { update: () => {}, destroy: () => {} };
}
