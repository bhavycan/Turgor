import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

// Project root with forward slashes (Windows paths break alias replacement otherwise).
const root = fileURLToPath(new URL('.', import.meta.url)).split('\\').join('/').replace(/\/$/, '');

export default defineConfig({
  resolve: {
    alias: [
      { find: /^@\/(.*)$/, replacement: `${root}/$1` },
      // 'server-only' throws outside React Server Components; tests run server code directly.
      { find: /^server-only$/, replacement: `${root}/tests/helpers/empty.ts` },
    ],
  },
  test: { include: ['tests/**/*.test.ts'], environment: 'node', testTimeout: 30_000, hookTimeout: 60_000 },
});
