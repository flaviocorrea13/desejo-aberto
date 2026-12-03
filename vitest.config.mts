import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const root = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    testTimeout: 30_000,
    hookTimeout: 90_000,
    // O teste de integração sobe um único PGlite; rodar arquivos em paralelo
    // evitaria disputa de porta. Unitários continuam rápidos.
    fileParallelism: false,
    pool: 'forks',
    setupFiles: ['tests/helpers/test-env.ts'],
  },
  resolve: {
    alias: {
      '@': `${root}src`,
    },
  },
});
