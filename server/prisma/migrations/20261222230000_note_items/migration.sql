-- Fase C: varios aparatos por nota.
-- Cada nota que ya existía pasa a tener un aparato "A" con sus datos de hoy.
-- El id del aparato migrado es 'itm' + id de la nota, para poder ligar
-- garantías y reingresos sin tablas temporales.

-- CreateTable
CREATE TABLE "note_items" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "letter" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "device_type" TEXT,
    "brand" TEXT NOT NULL,
    "model" TEXT,
    "serial_number" TEXT,
    "defect" TEXT NOT NULL,
    "notes" TEXT,
    "estimated_cost" DECIMAL,
    "final_cost" DECIMAL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "rework" BOOLEAN NOT NULL DEFAULT false,
    "work_done" TEXT,
    "notified_at" DATETIME,
    "delivered_at" DATETIME,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    "note_id" TEXT NOT NULL,
    "repaired_by_id" TEXT,
    "original_item_id" TEXT,
    CONSTRAINT "note_items_note_id_fkey" FOREIGN KEY ("note_id") REFERENCES "service_notes" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "note_items_repaired_by_id_fkey" FOREIGN KEY ("repaired_by_id") REFERENCES "technicians" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "note_items_original_item_id_fkey" FOREIGN KEY ("original_item_id") REFERENCES "note_items" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);


-- Datos: cada nota vieja → un aparato A (antes de quitar las columnas)
INSERT INTO "note_items" (
    "id", "letter", "position", "device_type", "brand", "model", "serial_number", "defect",
    "notes", "estimated_cost", "final_cost", "status", "rework", "work_done", "notified_at",
    "delivered_at", "created_at", "updated_at", "note_id", "repaired_by_id", "original_item_id"
)
SELECT
    'itm' || "id", 'A', 0, "device_type", "brand", "model", "serial_number", "defect",
    "notes", "estimated_cost", "final_cost", "status", "rework", "work_done", "notified_at",
    CASE WHEN "status" = 'delivered' THEN COALESCE("delivered_at", "updated_at") ELSE NULL END,
    "created_at", "updated_at", "id", "repaired_by_id",
    CASE WHEN "original_note_id" IS NOT NULL THEN 'itm' || "original_note_id" ELSE NULL END
FROM "service_notes";

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_service_notes" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "ticket_seq" INTEGER NOT NULL,
    "ticket_number" TEXT NOT NULL,
    "date" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "delivered_at" DATETIME,
    "search_text" TEXT NOT NULL DEFAULT '',
    "deleted_at" DATETIME,
    "deleted_by" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    "client_id" TEXT NOT NULL,
    "received_by_id" TEXT,
    "original_note_id" TEXT,
    CONSTRAINT "service_notes_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "service_notes_received_by_id_fkey" FOREIGN KEY ("received_by_id") REFERENCES "technicians" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "service_notes_original_note_id_fkey" FOREIGN KEY ("original_note_id") REFERENCES "service_notes" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_service_notes" ("client_id", "created_at", "date", "deleted_at", "deleted_by", "delivered_at", "id", "original_note_id", "received_by_id", "search_text", "status", "ticket_number", "ticket_seq", "updated_at") SELECT "client_id", "created_at", "date", "deleted_at", "deleted_by", "delivered_at", "id", "original_note_id", "received_by_id", "search_text", "status", "ticket_number", "ticket_seq", "updated_at" FROM "service_notes";
DROP TABLE "service_notes";
ALTER TABLE "new_service_notes" RENAME TO "service_notes";
CREATE UNIQUE INDEX "service_notes_ticket_seq_key" ON "service_notes"("ticket_seq");
CREATE UNIQUE INDEX "service_notes_ticket_number_key" ON "service_notes"("ticket_number");
CREATE INDEX "service_notes_status_date_idx" ON "service_notes"("status", "date");
CREATE INDEX "service_notes_client_id_idx" ON "service_notes"("client_id");
CREATE INDEX "service_notes_deleted_at_idx" ON "service_notes"("deleted_at");
CREATE TABLE "new_warranties" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "start_date" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "end_date" DATETIME NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    "note_item_id" TEXT NOT NULL,
    CONSTRAINT "warranties_note_item_id_fkey" FOREIGN KEY ("note_item_id") REFERENCES "note_items" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_warranties" ("created_at", "end_date", "id", "is_active", "start_date", "updated_at", "note_item_id") SELECT "created_at", "end_date", "id", "is_active", "start_date", "updated_at", 'itm' || "service_note_id" FROM "warranties";
DROP TABLE "warranties";
ALTER TABLE "new_warranties" RENAME TO "warranties";
CREATE UNIQUE INDEX "warranties_note_item_id_key" ON "warranties"("note_item_id");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "note_items_repaired_by_id_idx" ON "note_items"("repaired_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "note_items_note_id_letter_key" ON "note_items"("note_id", "letter");


-- El estado de la nota ahora es un resumen: un aparato "sin arreglo" que no se
-- ha devuelto sigue esperando al cliente (= listo para entregar).
UPDATE "service_notes" SET "status" = 'completed' WHERE "status" = 'unrepairable';
UPDATE "service_notes" SET "delivered_at" = NULL WHERE "status" <> 'delivered';
