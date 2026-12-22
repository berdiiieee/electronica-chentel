import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['server/test/**/*.test.ts'],
    environment: 'node',
    // Cada archivo de pruebas corre en su propio proceso con su propia base temporal
    pool: 'forks',
    testTimeout: 30_000,
    hookTimeout: 60_000
  }
})
