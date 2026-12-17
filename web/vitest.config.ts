import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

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
    // One worker shares the modules (the design system, its icons) between test files: loading them
    // again for each file took most of the time.
    pool: 'threads',
    isolate: false,
    // The platform packages: the design system imports its pictures (SVG files), which Vite
    // resolves and Node does not.
    server: { deps: { inline: [/@ismou-workspace\//] } },
    setupFiles: ['./test/support/setup.ts'],
  },
});
