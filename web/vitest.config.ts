import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

/**
 * The tests that replace a module (`vi.mock`: `navigateToUrl` of the web kit, parts of Artemis):
 * one another file already loaded keeps the real one, so they run isolated, each with the modules
 * of its own.
 */
const MOCKING = [
  'test/account/pages/delete-account.page.test.tsx',
  'test/sign-in/pages/consent.page.test.tsx',
  'test/sign-in/pages/register.page.test.tsx',
  'test/sign-in/pages/sign-in.page.test.tsx',
  'test/artemis/features/assistant/artemis-panel.test.tsx',
  'test/artemis/features/chat/assistant-chat-bubbles.test.tsx',
  'test/artemis/features/chat/turn-renders.test.tsx',
  'test/artemis/features/search/artemis-search.test.tsx',
];

export default defineConfig({
  resolve: {
    alias: [
      {
        // jsdom has no canvas: the mascot renders through an inert stand-in.
        find: /^open-bot-avatar\/dom$/,
        replacement: fileURLToPath(
          new URL('./test/support/mock-open-bot-avatar.ts', import.meta.url),
        ),
      },
    ],
  },
  test: {
    environment: 'jsdom',
    // The first test of a file loads its lazy route: more than the default 5 s on a busy machine.
    testTimeout: 15_000,
    pool: 'threads',
    // The platform packages: the design system imports its pictures (SVG files), which Vite
    // resolves and Node does not.
    server: { deps: { inline: [/@ismou-workspace\//] } },
    setupFiles: ['./test/support/setup.ts'],
    projects: [
      {
        extends: true,
        test: {
          name: 'shared',
          // One worker shares the modules (the design system, its icons) between test files:
          // loading them again for each file took most of the time.
          isolate: false,
          exclude: ['**/node_modules/**', ...MOCKING],
        },
      },
      { extends: true, test: { name: 'isolated', isolate: true, include: MOCKING } },
    ],
  },
});
