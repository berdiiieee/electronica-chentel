-- AlterTable
ALTER TABLE "service_notes" ADD COLUMN     "received_by_id" TEXT,
ADD COLUMN     "repaired_by_id" TEXT;

-- CreateTable
CREATE TABLE "technicians" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "technicians_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "service_notes" ADD CONSTRAINT "service_notes_received_by_id_fkey" FOREIGN KEY ("received_by_id") REFERENCES "technicians"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_notes" ADD CONSTRAINT "service_notes_repaired_by_id_fkey" FOREIGN KEY ("repaired_by_id") REFERENCES "technicians"("id") ON DELETE SET NULL ON UPDATE CASCADE;
