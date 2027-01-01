import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { alias: { '@apex/shared': path.resolve(import.meta.dirname, '../../packages/shared/src/index.ts') } },
  // Nest finds out what a class needs from the types of its constructor.
  oxc: { decorator: { legacy: true, emitDecoratorMetadata: true } },
  test: {
    include: ['test/**/*.test.ts'],
    globalSetup: './test/setup.ts',
    pool: 'forks',
    maxWorkers: Number(process.env.TEST_WORKERS ?? 4),
    testTimeout: 20_000,
    hookTimeout: 40_000,
  },
});
