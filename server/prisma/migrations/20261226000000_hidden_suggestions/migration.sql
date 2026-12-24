-- Lo que se quita con clic derecho de las listas de sugerencias (marcas, fallas, aparatos…)
CREATE TABLE "hidden_suggestions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "list" TEXT NOT NULL,
    "device_key" TEXT NOT NULL DEFAULT '',
    "name" TEXT NOT NULL,
    "name_key" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX "hidden_suggestions_list_device_key_name_key_key" ON "hidden_suggestions"("list", "device_key", "name_key");
