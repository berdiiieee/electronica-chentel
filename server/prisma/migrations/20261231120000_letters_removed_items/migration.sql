-- 1.1.0: la letra de un aparato ya no cambia si se quita otro, y lo que se quita se puede recuperar.
ALTER TABLE "service_notes" ADD COLUMN "lettered" BOOLEAN NOT NULL DEFAULT false;
-- Las que tienen (o tuvieron) varios aparatos: su etiqueta ya dice la letra
UPDATE "service_notes" SET "lettered" = true
WHERE "id" IN (SELECT "note_id" FROM "note_items" GROUP BY "note_id" HAVING COUNT(*) > 1 OR MAX("letter") <> 'A');

CREATE TABLE "removed_items" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "letter" TEXT NOT NULL,
    "data" TEXT NOT NULL,
    "deleted_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_by" TEXT,
    "note_id" TEXT NOT NULL,
    CONSTRAINT "removed_items_note_id_fkey" FOREIGN KEY ("note_id") REFERENCES "service_notes" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "removed_items_note_id_idx" ON "removed_items"("note_id");
