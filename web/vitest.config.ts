import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

/*
 * A file that replaces a module (`vi.mock`) needs modules of its own: shared, one it mocks may
 * already be loaded unmocked (or stay mocked for the next file), by the order the files ran in.
 */
const mocking = readdirSync(new URL('./test', import.meta.url), {
  recursive: true,
  encoding: 'utf8',
})
  .filter((file) => /\.test\.tsx?$/.test(file))
  .filter((file) =>
    readFileSync(new URL(`./test/${file}`, import.meta.url), 'utf8').includes('vi.mock('),
  )
  .map((file) => `test/${file}`);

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
        // One worker shares the modules (the design system, its icons) between test files:
        // loading them again for each file took most of the time.
        test: {
          name: 'shared',
          include: ['test/**/*.test.{ts,tsx}'],
          exclude: mocking,
          isolate: false,
        },
      },
      { extends: true, test: { name: 'mocking', include: mocking } },
    ],
  },
});
