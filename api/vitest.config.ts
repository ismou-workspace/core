import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Many tests start a whole core or run several turns: more than the default 5 s on a busy machine.
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
