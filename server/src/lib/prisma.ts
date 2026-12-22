import { PrismaClient } from '@prisma/client'
import { changes } from './changes'

const WRITES = new Set([
  'create',
  'createMany',
  'createManyAndReturn',
  'update',
  'updateMany',
  'updateManyAndReturn',
  'upsert',
  'delete',
  'deleteMany'
])

// DATABASE_URL la pone el proceso principal antes de arrancar el servidor.
// Cada escritura avisa qué tabla cambió (ver lib/changes.ts). Si una
// transacción se deshace, el aviso sobra pero no hace daño: solo recarga.
export const prisma = new PrismaClient().$extends({
  query: {
    $allModels: {
      async $allOperations({ model, operation, args, query }) {
        const result = await query(args)
        if (WRITES.has(operation)) changes.notify(model)
        return result
      }
    }
  }
})

export type Prisma = typeof prisma
export type Tx = Omit<Prisma, '$connect' | '$disconnect' | '$on' | '$transaction' | '$extends'>

export default prisma
