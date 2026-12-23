-- Sección "Etiquetas": datos opcionales de laptop / PC en el producto y las últimas etiquetas impresas
ALTER TABLE "products" ADD COLUMN "short_name" TEXT;
ALTER TABLE "products" ADD COLUMN "cpu" TEXT;
ALTER TABLE "products" ADD COLUMN "ram" TEXT;
ALTER TABLE "products" ADD COLUMN "storage" TEXT;
ALTER TABLE "products" ADD COLUMN "os" TEXT;

CREATE TABLE "saved_labels" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "kind" TEXT NOT NULL,
    "data" TEXT NOT NULL,
    "printed_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
