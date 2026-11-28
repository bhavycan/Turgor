// Live evaluations that call real APIs. Run on demand: npm run eval:doctor
import { defineConfig } from 'vitest/config';
import base from './vitest.config';

export default defineConfig({
  ...base,
  test: { ...base.test, include: ['tests/**/*.eval.ts'], fileParallelism: false, testTimeout: 60_000 },
});
