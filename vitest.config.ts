import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['server/test/**/*.test.ts'],
    environment: 'node',
    // Si algo abre Prisma antes de que el ayudante fije la base temporal, falla
    // en vez de usar la base de desarrollo (.env → .dev-data)
    env: { DATABASE_URL: 'file:/no-existe/chentel-pruebas-sin-base.db' },
    // Cada archivo de pruebas corre en su propio proceso con su propia base temporal
    pool: 'forks',
    testTimeout: 30_000,
    hookTimeout: 60_000
  }
})
