import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    preserveSymlinks: true,
  },
  test: {
    root: path.resolve(__dirname),
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
