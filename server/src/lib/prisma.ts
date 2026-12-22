import { PrismaClient } from '@prisma/client'

// DATABASE_URL la pone el proceso principal antes de arrancar el servidor.
export const prisma = new PrismaClient()

export type Tx = Omit<
  PrismaClient,
  '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'
>

export default prisma
