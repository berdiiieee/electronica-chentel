/**
 * Datos de PRUEBA para desarrollo (npm run db:seed). Borra todo y crea clientes,
 * técnicos y notas de ejemplo. Los teléfonos son imposibles (000...) para que
 * nunca le llegue un WhatsApp a una persona real.
 *
 * Solo corre sobre la base de desarrollo (.dev-data); se niega con cualquier otra.
 */
import fs from 'fs'
import path from 'path'
import { PrismaClient, type Prisma } from '@prisma/client'
import { normalizeText, buildSearchText } from '../src/lib/text'
import { formatTicket } from '../src/services/ticket'
import { noteSearchText, summarizeNoteStatus } from '../src/lib/note-status'
import { hashSecret, normalizeRecoveryCode } from '../src/lib/secret-hash'

/** PIN y código de recuperación de PRUEBA (solo .dev-data). */
const DEV_PIN = '1234'
const DEV_RECOVERY = 'CHENT-AAAAA-BBBBB-CCCCC'

const url = process.env.DATABASE_URL ?? ''
if (!url.includes('.dev-data')) {
  console.error(
    `Seed cancelado: solo se usa con la base de desarrollo (.dev-data). DATABASE_URL=${url}`
  )
  process.exit(1)
}

const prisma = new PrismaClient()

const clientData = [
  { name: 'Fernanda Ríos', phone: '0000001001' },
  { name: 'Ricardo Mendoza', phone: '0000001002' },
  { name: 'Diana Paredes', phone: '0000001003' },
  { name: 'Héctor Vázquez', phone: '0000001004' },
  { name: 'Claudia Núñez', phone: '0000001010' },
  { name: 'Alejandro Delgado', phone: '0000001005' },
  { name: 'Mariana Islas', phone: '0000001006' },
  { name: 'Jorge Peña', phone: '0000001007' },
  { name: 'Liliana Soto', phone: '0000001008' },
  { name: 'Daniel Zavala', phone: '0000001009' }
]

const technicianData = ['Vicente', 'Roberto', 'Antonio']

interface NoteSeed {
  ticketNumber: string
  clientIdx: number
  deviceType: string
  brand: string
  model?: string
  serialNumber?: string
  defect: string
  notes?: string
  workDone?: string
  estimatedCost?: number
  finalCost?: number
  status: string
  daysAgo: number
  warrantyDays?: number
  rework: boolean
  originalTicketRef?: string
  /** Más aparatos en la misma nota (B, C…) */
  more?: ItemSeed[]
}

interface ItemSeed {
  deviceType: string
  brand: string
  model?: string
  defect: string
  notes?: string
  workDone?: string
  estimatedCost?: number
  finalCost?: number
  status: string
}

const noteData: NoteSeed[] = [
  {
    ticketNumber: 'ID-1001',
    clientIdx: 0,
    deviceType: 'Smartphone',
    brand: 'Motorola',
    model: 'Edge 50',
    serialNumber: 'MOTO-ED50-001',
    defect: 'Pantalla rota',
    notes: 'Golpe en la esquina superior izquierda. El display quedó inservible.',
    workDone: 'Cambio de display completo. Se probó táctil y funcionamiento general.',
    estimatedCost: 2200,
    finalCost: 2100,
    status: 'delivered',
    daysAgo: 60,
    warrantyDays: 90,
    rework: false
  },
  {
    ticketNumber: 'ID-1002',
    clientIdx: 1,
    deviceType: 'Laptop',
    brand: 'HP',
    model: 'Pavilion 15',
    serialNumber: 'HP-PAV15-002',
    defect: 'No enciende',
    notes: 'Cliente reporta que dejó de funcionar después de una actualización de Windows.',
    estimatedCost: 600,
    status: 'pending',
    daysAgo: 55,
    rework: false
  },
  {
    ticketNumber: 'ID-1003',
    clientIdx: 2,
    deviceType: 'Smartphone',
    brand: 'Apple',
    model: 'iPhone 15 Pro',
    serialNumber: 'APL-IP15P-003',
    defect: 'Batería no dura',
    notes: 'Batería al 78% de capacidad máxima. Se agota en medio día.',
    workDone: 'Reemplazo de batería por una original. Calibración y prueba de carga.',
    estimatedCost: 1200,
    finalCost: 1150,
    status: 'delivered',
    daysAgo: 50,
    warrantyDays: 90,
    rework: false
  },
  {
    ticketNumber: 'ID-1004',
    clientIdx: 3,
    deviceType: 'PC',
    brand: 'Armada',
    model: 'Pro Gamer',
    serialNumber: 'ARM-PG-004',
    defect: 'Se apaga sola',
    notes: 'La PC se apaga aleatoriamente después de 20-30 minutos de uso.',
    workDone:
      'Se reemplazó pasta térmica del procesador y se limpió el disipador. Pruebas de estabilidad superadas.',
    estimatedCost: 500,
    finalCost: 450,
    status: 'completed',
    daysAgo: 45,
    rework: false,
    more: [
      {
        deviceType: 'Monitor',
        brand: 'Samsung',
        model: 'Odyssey G5',
        defect: 'Líneas en la pantalla',
        workDone: 'Se cambió el cable flex del panel.',
        estimatedCost: 900,
        finalCost: 900,
        status: 'delivered'
      }
    ]
  },
  {
    ticketNumber: 'ID-1005',
    clientIdx: 4,
    deviceType: 'Tablet',
    brand: 'Samsung',
    model: 'Galaxy Tab A9',
    serialNumber: 'SAMS-TABA9-005',
    defect: 'Táctil no responde',
    notes: 'Cliente invitado. La mitad inferior de la pantalla no responde al tacto.',
    estimatedCost: 1500,
    finalCost: 1400,
    status: 'delivered',
    daysAgo: 35,
    warrantyDays: 30,
    rework: false
  },
  {
    ticketNumber: 'ID-1006',
    clientIdx: 5,
    deviceType: 'TV / Television',
    brand: 'Hisense',
    model: '50A7N',
    serialNumber: 'HIS-50A7-006',
    defect: 'No enciende',
    notes:
      'El foco rojo de stand-by prende pero la TV no responde al control ni al botón de encendido.',
    estimatedCost: 900,
    status: 'pending',
    daysAgo: 30,
    rework: false
  },
  {
    ticketNumber: 'ID-1007',
    clientIdx: 6,
    deviceType: 'Impresora',
    brand: 'Epson',
    model: 'L3250',
    serialNumber: 'EPS-L3250-007',
    defect: 'No imprime',
    notes: 'Enciende pero manda error "tinta no reconocida" y no imprime.',
    estimatedCost: 350,
    status: 'cancelled',
    daysAgo: 25,
    rework: false
  },
  {
    ticketNumber: 'ID-1008',
    clientIdx: 7,
    deviceType: 'Bocina / Altavoz',
    brand: 'Sony',
    model: 'SRS-XB43',
    defect: 'Bluetooth no conecta',
    notes: 'El Bluetooth ya no aparece en dispositivos cercanos. Se intentó resetear.',
    estimatedCost: 500,
    status: 'completed',
    daysAgo: 20,
    rework: false
  },
  {
    ticketNumber: 'ID-1009',
    clientIdx: 8,
    deviceType: 'Laptop',
    brand: 'Lenovo',
    model: 'ThinkPad X1 Carbon',
    serialNumber: 'LEN-TPX1-009',
    defect: 'Teclas se atoran',
    notes: 'Varias teclas del lado derecho se atoran al presionarlas. Posible suciedad o desgaste.',
    estimatedCost: 800,
    finalCost: 750,
    status: 'delivered',
    daysAgo: 15,
    warrantyDays: 90,
    rework: false
  },
  {
    ticketNumber: 'ID-1010',
    clientIdx: 9,
    deviceType: 'Consola',
    brand: 'Sony',
    model: 'PlayStation 5',
    serialNumber: 'SONY-PS5-010',
    defect: 'Sobrecalienta',
    notes: 'Se apaga a los 15 minutos de juego. El ventilador suena muy fuerte.',
    estimatedCost: 700,
    status: 'pending',
    daysAgo: 10,
    rework: false,
    more: [
      {
        deviceType: 'Control',
        brand: 'Sony',
        model: 'DualSense',
        defect: 'Drift en el stick izquierdo',
        estimatedCost: 250,
        status: 'completed',
        workDone: 'Cambio de módulo de stick.',
        finalCost: 250
      }
    ]
  },
  {
    ticketNumber: 'ID-1011',
    clientIdx: 0,
    deviceType: 'Smartphone',
    brand: 'Motorola',
    model: 'Edge 50',
    serialNumber: 'MOTO-ED50-001',
    defect: 'Carga intermitente',
    notes: 'El pin de carga quedó flojo después de la reparación anterior.',
    workDone: 'Se reemplazó el módulo de carga completo. Se verificó que carga correctamente.',
    estimatedCost: 0,
    finalCost: 0,
    status: 'delivered',
    daysAgo: 5,
    warrantyDays: 30,
    rework: true,
    originalTicketRef: 'ID-1001'
  },
  {
    ticketNumber: 'ID-1012',
    clientIdx: 2,
    deviceType: 'Smartphone',
    brand: 'Apple',
    model: 'iPhone 15 Pro',
    serialNumber: 'APL-IP15P-003',
    defect: 'Batería sigue fallando',
    notes:
      'El cliente reporta que la batería nueva también se descarga rápido. Posible problema de placa.',
    estimatedCost: 0,
    status: 'pending',
    daysAgo: 2,
    rework: true,
    originalTicketRef: 'ID-1003'
  }
]

function daysAgo(days: number): Date {
  const d = new Date()
  d.setDate(d.getDate() - days)
  d.setHours(10, 0, 0, 0)
  return d
}

async function main(): Promise<void> {
  console.log('Borrando datos de prueba…')
  await prisma.whatsAppMessage.deleteMany()
  await prisma.warranty.deleteMany()
  await prisma.noteItem.updateMany({ data: { originalItemId: null } })
  await prisma.noteItem.deleteMany()
  await prisma.part.deleteMany()
  await prisma.productSale.deleteMany()
  await prisma.product.deleteMany()
  await prisma.serviceNote.updateMany({ data: { originalNoteId: null } })
  await prisma.serviceNote.deleteMany()
  await prisma.client.deleteMany()
  await prisma.technician.deleteMany()
  await prisma.auditLog.deleteMany()
  await prisma.counter.deleteMany()
  await prisma.device.deleteMany()
  await prisma.backupLog.deleteMany()
  await prisma.setting.deleteMany({ where: { key: { startsWith: 'internal.backup' } } })

  // El catálogo de aparatos lo carga la app al arrancar (server/src/db/bootstrap.ts)
  const { bootstrapDatabase } = await import('../src/db/bootstrap')
  await bootstrapDatabase()

  const technicians = await Promise.all(
    technicianData.map((name) =>
      prisma.technician.create({ data: { name, nameKey: normalizeText(name) } })
    )
  )
  console.log(`  ✓ ${technicians.length} técnicos`)

  const clients = await Promise.all(
    clientData.map((c) =>
      prisma.client.create({ data: { ...c, searchText: buildSearchText(c.name) } })
    )
  )
  console.log(`  ✓ ${clients.length} clientes`)

  const noteMap = new Map<string, string>() // folio -> id
  let lastSeq = 0
  for (const [i, n] of noteData.entries()) {
    const noteDate = daysAgo(n.daysAgo)
    const ticketSeq = Number(n.ticketNumber.replace('ID-', ''))
    lastSeq = Math.max(lastSeq, ticketSeq)
    const items = [
      { ...n, letter: 'A' },
      ...(n.more ?? []).map((m, k) => ({
        ...m,
        letter: String.fromCharCode(66 + k),
        rework: false,
        serialNumber: undefined as string | undefined
      }))
    ]
    const ticketNumber = formatTicket(ticketSeq)
    const summary = summarizeNoteStatus(
      items.map((it) => ({
        status: it.status,
        deliveredAt: it.status === 'delivered' ? noteDate : null
      }))
    )
    const note = await prisma.serviceNote.create({
      data: {
        ticketSeq,
        ticketNumber,
        clientId: clients[n.clientIdx].id,
        status: summary,
        date: noteDate,
        createdAt: noteDate,
        deliveredAt: summary === 'delivered' ? noteDate : null,
        originalNoteId: n.originalTicketRef ? noteMap.get(n.originalTicketRef) : undefined,
        receivedById: technicians[i % technicians.length].id,
        searchText: noteSearchText({ ticketNumber, lettered: items.length > 1 }, items),
        lettered: items.length > 1
      }
    })
    noteMap.set(n.ticketNumber, note.id)

    for (const [pos, it] of items.entries()) {
      const delivered = it.status === 'delivered'
      const item = await prisma.noteItem.create({
        data: {
          noteId: note.id,
          letter: it.letter,
          position: pos,
          deviceType: it.deviceType,
          brand: it.brand,
          model: it.model ?? null,
          serialNumber: it.serialNumber ?? null,
          defect: it.defect,
          notes: it.notes ?? null,
          workDone: it.workDone ?? null,
          estimatedCost: it.estimatedCost ?? undefined,
          finalCost: it.finalCost ?? undefined,
          status: it.status,
          rework: it.rework,
          deliveredAt: delivered ? noteDate : null,
          repairedById:
            it.status === 'pending' ? null : technicians[(i + 1) % technicians.length].id,
          createdAt: noteDate,
          originalItemId:
            n.originalTicketRef && pos === 0
              ? ((
                  await prisma.noteItem.findFirst({
                    where: { noteId: noteMap.get(n.originalTicketRef), letter: 'A' }
                  })
                )?.id ?? null)
              : null
        }
      })

      if (delivered && n.warrantyDays) {
        const endDate = new Date(noteDate)
        endDate.setDate(endDate.getDate() + n.warrantyDays)
        await prisma.warranty.create({
          data: {
            noteItemId: item.id,
            startDate: noteDate,
            endDate,
            isActive: endDate > new Date()
          }
        })
      }
    }
  }
  await prisma.counter.update({ where: { name: 'ticket' }, data: { value: lastSeq } })
  console.log(`  ✓ ${noteData.length} notas (siguiente folio: ${formatTicket(lastSeq + 1)})`)

  // Mis productos y Partes (uno en cada pestaña)
  const days = (n: number): Date => new Date(Date.now() - n * 86_400_000)
  const product = (
    data: Omit<Prisma.ProductUncheckedCreateInput, 'searchText'>
  ): Promise<{ id: string; description: string }> =>
    prisma.product.create({
      data: { ...data, searchText: buildSearchText(data.description, data.notes) }
    })
  await product({
    description: 'Laptop HP Pavilion i5, 8 GB',
    detailsOnPurchase: 'Sin disco duro',
    purchasePrice: 1800,
    expectedPrice: 3500,
    minPrice: 3000,
    createdAt: days(6)
  })
  await product({
    description: 'Xbox One S 1 TB',
    workDone: 'Limpieza y pasta térmica',
    purchasePrice: 1500,
    expectedPrice: 2800,
    minPrice: 2400,
    status: 'for_sale',
    createdAt: days(12)
  })
  const sold = await product({
    description: 'iPhone 11 64 GB',
    workDone: 'Batería nueva',
    purchasePrice: 3200,
    partsCost: 450,
    expectedPrice: 5000,
    salePrice: 4800,
    quantity: 0,
    status: 'sold',
    soldAt: days(2),
    createdAt: days(20)
  })
  await prisma.productSale.create({
    data: { productId: sold.id, quantity: 1, unitPrice: 4800, soldAt: days(2) }
  })
  const tv = await product({
    description: 'Smart TV Samsung 50"',
    purchasePrice: 900,
    quantity: 0,
    partsQuantity: 1,
    status: 'scrapped',
    notes: 'A partes: Panel roto',
    createdAt: days(30)
  })
  await prisma.part.create({
    data: {
      name: tv.description,
      origin: 'from_product',
      sourceProductId: tv.id,
      purchasePrice: 900,
      reason: 'Panel roto'
    }
  })
  await prisma.part.createMany({
    data: [
      { name: 'Capacitor 1000 µF 25 V', quantity: 10, purchasePrice: 6 },
      { name: 'Flex de carga iPhone 11', quantity: 2, purchasePrice: 180 },
      { name: 'Fusible 5 A', quantity: 0, status: 'out_of_stock', purchasePrice: 4 }
    ]
  })
  console.log('  ✓ 4 productos y 4 partes')

  // Configuración inicial ya hecha, para que `npm run dev` no pida el asistente
  const internal = async (key: string, value: unknown): Promise<void> => {
    const k = `internal.${key}`
    await prisma.setting.upsert({
      where: { key: k },
      create: { key: k, value: JSON.stringify(value) },
      update: { value: JSON.stringify(value) }
    })
  }
  await internal('adminPin', await hashSecret(DEV_PIN))
  await internal('recoveryCode', await hashSecret(normalizeRecoveryCode(DEV_RECOVERY)!))
  await internal('setupDone', { at: new Date().toISOString() })
  console.log(`  ✓ PIN del encargado: ${DEV_PIN} · código de recuperación: ${DEV_RECOVERY}`)

  // La URL relativa de Prisma se cuenta desde la carpeta del schema (esta misma)
  const devDir = path.dirname(path.resolve(__dirname, url.replace(/^file:/, '')))
  const configPath = path.join(devDir, 'config.json')
  if (!fs.existsSync(configPath)) {
    fs.writeFileSync(
      configPath,
      JSON.stringify({ mode: 'principal', deviceName: 'Taller' }, null, 2)
    )
    console.log(`  ✓ ${configPath} (PC principal "Taller")`)
  }
  console.log('\n✓ Datos de prueba listos')
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
