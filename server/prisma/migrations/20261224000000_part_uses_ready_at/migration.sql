-- Historial de piezas usadas ("Usé…") y el día en que cada aparato quedó listo.
-- Con eso salen las fechas de cada paso, el costo de piezas por reparación y las
-- estadísticas (tiempo de reparación, gasto en piezas).

-- AlterTable
ALTER TABLE "note_items" ADD COLUMN "ready_at" DATETIME;

-- CreateTable
CREATE TABLE "part_uses" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "part_name" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unit_cost" DECIMAL,
    "device" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "part_id" TEXT,
    "note_item_id" TEXT,
    CONSTRAINT "part_uses_part_id_fkey" FOREIGN KEY ("part_id") REFERENCES "parts" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "part_uses_note_item_id_fkey" FOREIGN KEY ("note_item_id") REFERENCES "note_items" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "part_uses_created_at_idx" ON "part_uses"("created_at");

-- CreateIndex
CREATE INDEX "part_uses_part_id_idx" ON "part_uses"("part_id");

-- CreateIndex
CREATE INDEX "part_uses_note_item_id_idx" ON "part_uses"("note_item_id");


-- Aparatos que ya estaban listos: el aviso de "listo" es lo más cercano que hay. Los que
-- siguen listos o sin arreglo y no se avisaron toman su último cambio. Los entregados
-- sin aviso se quedan sin fecha (no se sabe cuándo quedaron listos).
UPDATE "note_items" SET "ready_at" = "notified_at"
WHERE "notified_at" IS NOT NULL AND "status" IN ('completed', 'delivered', 'unrepairable');
UPDATE "note_items" SET "ready_at" = "updated_at"
WHERE "ready_at" IS NULL AND "status" IN ('completed', 'unrepairable') AND "delivered_at" IS NULL;
