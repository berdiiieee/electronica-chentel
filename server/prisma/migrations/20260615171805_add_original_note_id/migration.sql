-- AlterTable
ALTER TABLE "service_notes" ADD COLUMN     "original_note_id" TEXT;

-- AddForeignKey
ALTER TABLE "service_notes" ADD CONSTRAINT "service_notes_original_note_id_fkey" FOREIGN KEY ("original_note_id") REFERENCES "service_notes"("id") ON DELETE SET NULL ON UPDATE CASCADE;
