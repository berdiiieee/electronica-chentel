-- 1.0.9: clientes sin teléfono, "el cliente no quiso", anticipo regresado y qué pasó con cada
-- aviso de WhatsApp. Todo se agrega vacío: ninguna nota cambia.

-- SQLite no deja quitar un NOT NULL: se rehace la tabla de clientes con sus mismos datos
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_clients" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "phone_country" TEXT NOT NULL DEFAULT 'mx',
    "email" TEXT,
    "address" TEXT,
    "notes" TEXT,
    "other_names" TEXT,
    "search_text" TEXT NOT NULL DEFAULT '',
    "deleted_at" DATETIME,
    "deleted_by" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL
);
INSERT INTO "new_clients" ("address", "created_at", "deleted_at", "deleted_by", "email", "id", "name", "notes", "other_names", "phone", "phone_country", "search_text", "updated_at") SELECT "address", "created_at", "deleted_at", "deleted_by", "email", "id", "name", "notes", "other_names", "phone", "phone_country", "search_text", "updated_at" FROM "clients";
DROP TABLE "clients";
ALTER TABLE "new_clients" RENAME TO "clients";
CREATE UNIQUE INDEX "clients_phone_key" ON "clients"("phone");
CREATE INDEX "clients_deleted_at_idx" ON "clients"("deleted_at");

-- Avisos de WhatsApp: de qué son, si se mandaron a mano y si ya se le avisó por otro lado
ALTER TABLE "whatsapp_messages" ADD COLUMN "kind" TEXT;
ALTER TABLE "whatsapp_messages" ADD COLUMN "manual" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "whatsapp_messages" ADD COLUMN "dismissed_at" DATETIME;
ALTER TABLE "whatsapp_messages" ADD COLUMN "other_country" TEXT;

-- Aparatos: "el cliente no quiso" y su último aviso
ALTER TABLE "note_items" ADD COLUMN "declined" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "note_items" ADD COLUMN "notice_message_id" TEXT REFERENCES "whatsapp_messages" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "note_items_notice_message_id_idx" ON "note_items"("notice_message_id");

-- Notas: el anticipo se le regresó al cliente
ALTER TABLE "service_notes" ADD COLUMN "deposit_returned" BOOLEAN NOT NULL DEFAULT false;

PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
