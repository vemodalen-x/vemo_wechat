import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
export default defineConfig({
  resolve: {
    alias: { '@mealmeet/shared': fileURLToPath(new URL('./shared', import.meta.url)) },
    extensions: ['.ts', '.mjs', '.js', '.json'],
  },
  test: { include: ['tests/**/*.test.ts'], clearMocks: true },
});
