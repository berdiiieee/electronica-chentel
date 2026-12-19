import prisma from '../lib/prisma'

export async function generateTicketNumber(): Promise<string> {
  const result = await prisma.$transaction(async (tx) => {
    const lastNote = await tx.serviceNote.findFirst({
      orderBy: { ticketNumber: 'desc' },
      select: { ticketNumber: true }
    })

    const lastNum = lastNote ? parseInt(lastNote.ticketNumber.replace('ID-', ''), 10) : 0
    const nextNum = lastNum + 1
    return `ID-${String(nextNum).padStart(4, '0')}`
  })

  return result
}
