-- CreateTable
CREATE TABLE "backup_log" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "kind" TEXT NOT NULL,
    "file" TEXT,
    "size_bytes" INTEGER,
    "notes" INTEGER,
    "ok" BOOLEAN NOT NULL,
    "verified" BOOLEAN NOT NULL DEFAULT false,
    "error" TEXT,
    "device" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE INDEX "backup_log_created_at_idx" ON "backup_log"("created_at");
