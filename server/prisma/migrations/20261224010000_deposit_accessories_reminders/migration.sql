-- Anticipo de la nota, accesorios de cada aparato, recordatorios y "se quedó en el taller"
ALTER TABLE "service_notes" ADD COLUMN "deposit" DECIMAL;
ALTER TABLE "service_notes" ADD COLUMN "deposit_at" DATETIME;
ALTER TABLE "service_notes" ADD COLUMN "deposit_used_at" DATETIME;
ALTER TABLE "note_items" ADD COLUMN "accessories" TEXT;
ALTER TABLE "note_items" ADD COLUMN "reminded_at" DATETIME;
ALTER TABLE "note_items" ADD COLUMN "reminder_count" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "note_items" ADD COLUMN "abandoned_at" DATETIME;
