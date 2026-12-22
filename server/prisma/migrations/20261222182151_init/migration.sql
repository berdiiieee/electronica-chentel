-- CreateTable
CREATE TABLE "clients" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "phone_country" TEXT NOT NULL DEFAULT 'mx',
    "email" TEXT,
    "address" TEXT,
    "notes" TEXT,
    "search_text" TEXT NOT NULL DEFAULT '',
    "deleted_at" DATETIME,
    "deleted_by" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "service_notes" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "ticket_seq" INTEGER NOT NULL,
    "ticket_number" TEXT NOT NULL,
    "date" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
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
    "delivered_at" DATETIME,
    "notified_at" DATETIME,
    "search_text" TEXT NOT NULL DEFAULT '',
    "deleted_at" DATETIME,
    "deleted_by" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    "client_id" TEXT NOT NULL,
    "received_by_id" TEXT,
    "repaired_by_id" TEXT,
    "original_note_id" TEXT,
    CONSTRAINT "service_notes_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "service_notes_received_by_id_fkey" FOREIGN KEY ("received_by_id") REFERENCES "technicians" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "service_notes_repaired_by_id_fkey" FOREIGN KEY ("repaired_by_id") REFERENCES "technicians" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "service_notes_original_note_id_fkey" FOREIGN KEY ("original_note_id") REFERENCES "service_notes" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "technicians" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "name_key" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "warranties" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "start_date" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "end_date" DATETIME NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    "service_note_id" TEXT NOT NULL,
    CONSTRAINT "warranties_service_note_id_fkey" FOREIGN KEY ("service_note_id") REFERENCES "service_notes" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "products" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "description" TEXT NOT NULL,
    "details_on_purchase" TEXT,
    "work_done" TEXT,
    "purchase_price" DECIMAL NOT NULL,
    "expected_price" DECIMAL,
    "min_price" DECIMAL,
    "sale_price" DECIMAL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "original_quantity" INTEGER NOT NULL DEFAULT 1,
    "parts_quantity" INTEGER NOT NULL DEFAULT 0,
    "parts_cost" DECIMAL NOT NULL DEFAULT 0,
    "notes" TEXT,
    "status" TEXT NOT NULL DEFAULT 'in_progress',
    "sold_at" DATETIME,
    "search_text" TEXT NOT NULL DEFAULT '',
    "deleted_at" DATETIME,
    "deleted_by" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "product_sales" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "unit_price" DECIMAL NOT NULL,
    "sold_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "product_id" TEXT NOT NULL,
    CONSTRAINT "product_sales_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "parts" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "origin" TEXT NOT NULL DEFAULT 'purchased',
    "source_product_id" TEXT,
    "purchase_price" DECIMAL,
    "reason" TEXT,
    "taken_note" TEXT,
    "status" TEXT NOT NULL DEFAULT 'available',
    "deleted_at" DATETIME,
    "deleted_by" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "parts_source_product_id_fkey" FOREIGN KEY ("source_product_id") REFERENCES "products" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "device_types" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "name_key" TEXT NOT NULL
);

-- CreateTable
CREATE TABLE "device_synonyms" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "name_key" TEXT NOT NULL,
    "device_type_id" TEXT NOT NULL,
    CONSTRAINT "device_synonyms_device_type_id_fkey" FOREIGN KEY ("device_type_id") REFERENCES "device_types" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "device_brands" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "name_key" TEXT NOT NULL,
    "device_type_id" TEXT NOT NULL,
    CONSTRAINT "device_brands_device_type_id_fkey" FOREIGN KEY ("device_type_id") REFERENCES "device_types" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "device_defects" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "name_key" TEXT NOT NULL,
    "device_type_id" TEXT NOT NULL,
    CONSTRAINT "device_defects_device_type_id_fkey" FOREIGN KEY ("device_type_id") REFERENCES "device_types" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "note_suggestions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "text" TEXT NOT NULL,
    "text_key" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "whatsapp_messages" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "to" TEXT NOT NULL,
    "phone_country" TEXT NOT NULL DEFAULT 'mx',
    "message" TEXT NOT NULL,
    "with_logo" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "sent_at" DATETIME,
    "error_message" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    "service_note_id" TEXT NOT NULL,
    CONSTRAINT "whatsapp_messages_service_note_id_fkey" FOREIGN KEY ("service_note_id") REFERENCES "service_notes" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "counters" (
    "name" TEXT NOT NULL PRIMARY KEY,
    "value" INTEGER NOT NULL
);

-- CreateTable
CREATE TABLE "settings" (
    "key" TEXT NOT NULL PRIMARY KEY,
    "value" TEXT NOT NULL,
    "updated_at" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "audit_log" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "action" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entity_id" TEXT,
    "summary" TEXT NOT NULL,
    "device" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE UNIQUE INDEX "clients_phone_key" ON "clients"("phone");

-- CreateIndex
CREATE INDEX "clients_deleted_at_idx" ON "clients"("deleted_at");

-- CreateIndex
CREATE UNIQUE INDEX "service_notes_ticket_seq_key" ON "service_notes"("ticket_seq");

-- CreateIndex
CREATE UNIQUE INDEX "service_notes_ticket_number_key" ON "service_notes"("ticket_number");

-- CreateIndex
CREATE INDEX "service_notes_status_date_idx" ON "service_notes"("status", "date");

-- CreateIndex
CREATE INDEX "service_notes_client_id_idx" ON "service_notes"("client_id");

-- CreateIndex
CREATE INDEX "service_notes_deleted_at_idx" ON "service_notes"("deleted_at");

-- CreateIndex
CREATE UNIQUE INDEX "technicians_name_key_key" ON "technicians"("name_key");

-- CreateIndex
CREATE UNIQUE INDEX "warranties_service_note_id_key" ON "warranties"("service_note_id");

-- CreateIndex
CREATE INDEX "products_deleted_at_idx" ON "products"("deleted_at");

-- CreateIndex
CREATE INDEX "parts_deleted_at_idx" ON "parts"("deleted_at");

-- CreateIndex
CREATE UNIQUE INDEX "device_types_name_key" ON "device_types"("name");

-- CreateIndex
CREATE UNIQUE INDEX "device_types_name_key_key" ON "device_types"("name_key");

-- CreateIndex
CREATE UNIQUE INDEX "device_synonyms_name_key_key" ON "device_synonyms"("name_key");

-- CreateIndex
CREATE UNIQUE INDEX "device_brands_device_type_id_name_key_key" ON "device_brands"("device_type_id", "name_key");

-- CreateIndex
CREATE UNIQUE INDEX "device_defects_device_type_id_name_key_key" ON "device_defects"("device_type_id", "name_key");

-- CreateIndex
CREATE UNIQUE INDEX "note_suggestions_text_key_key" ON "note_suggestions"("text_key");

-- CreateIndex
CREATE INDEX "whatsapp_messages_status_idx" ON "whatsapp_messages"("status");

-- CreateIndex
CREATE INDEX "audit_log_created_at_idx" ON "audit_log"("created_at");
