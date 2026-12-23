-- Varios teléfonos por cliente. El principal sigue en clients.phone; los demás van
-- en client_phones. Cada nota guarda a qué número se le avisa por WhatsApp.

-- AlterTable
ALTER TABLE "clients" ADD COLUMN "other_names" TEXT;

-- AlterTable
ALTER TABLE "service_notes" ADD COLUMN "client_name" TEXT;
ALTER TABLE "service_notes" ADD COLUMN "contact_country" TEXT;
ALTER TABLE "service_notes" ADD COLUMN "contact_phone" TEXT;

-- CreateTable
CREATE TABLE "client_phones" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "phone" TEXT NOT NULL,
    "phone_country" TEXT NOT NULL DEFAULT 'mx',
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "client_id" TEXT NOT NULL,
    CONSTRAINT "client_phones_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "client_phones_phone_key" ON "client_phones"("phone");

-- CreateIndex
CREATE INDEX "client_phones_client_id_idx" ON "client_phones"("client_id");

-- Notas traídas del programa anterior: ahí la marca "X", "NA", "-"… quería decir
-- "sin marca" (salía "BOCINA NA"). Solo las que vinieron de ese programa.
UPDATE "note_items" SET "brand" = ''
WHERE upper(trim("brand")) IN ('X', 'XX', 'XXX', 'NA', 'N/A', 'N.A.', '-', '--', '.')
  AND "note_id" IN (
    SELECT n."id" FROM "service_notes" n
    WHERE n."ticket_seq" IN (
      SELECT CAST(j."value" AS INTEGER)
      FROM "settings" s, json_each(s."value", '$.seqs') j
      WHERE s."key" = 'internal.legacyImport'
    )
  );
