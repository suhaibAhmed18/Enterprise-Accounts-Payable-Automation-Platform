import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    // Tests of the public functions use the built package, as the product does: the thread can only load built files.
    alias: { '@apex/reading': fileURLToPath(new URL('./dist/index.js', import.meta.url)) },
  },
  test: {
    include: ['test/**/*.test.ts'],
    testTimeout: 60_000,
    // Recognition needs a lot of memory, so at most two test files run side by side.
    maxWorkers: 2,
  },
});
