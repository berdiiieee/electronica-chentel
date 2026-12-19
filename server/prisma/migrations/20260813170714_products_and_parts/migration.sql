/*
  Warnings:

  - You are about to drop the `refurbished_parts` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `refurbished_units` table. If the table is not empty, all the data it contains will be lost.
  - You are about to drop the `scrap_parts` table. If the table is not empty, all the data it contains will be lost.

*/
-- DropForeignKey
ALTER TABLE "refurbished_parts" DROP CONSTRAINT "refurbished_parts_refurbishedUnitId_fkey";

-- DropForeignKey
ALTER TABLE "refurbished_units" DROP CONSTRAINT "refurbished_units_clientId_fkey";

-- DropTable
DROP TABLE "refurbished_parts";

-- DropTable
DROP TABLE "refurbished_units";

-- DropTable
DROP TABLE "scrap_parts";

-- CreateTable
CREATE TABLE "products" (
    "id" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "details_on_purchase" TEXT,
    "work_done" TEXT,
    "purchase_price" DECIMAL(65,30) NOT NULL,
    "expected_price" DECIMAL(65,30),
    "min_price" DECIMAL(65,30),
    "status" TEXT NOT NULL DEFAULT 'in_progress',
    "sold_at" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "parts" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "origin" TEXT NOT NULL DEFAULT 'purchased',
    "source_product_id" TEXT,
    "purchase_price" DECIMAL(65,30),
    "status" TEXT NOT NULL DEFAULT 'available',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "parts_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "parts" ADD CONSTRAINT "parts_source_product_id_fkey" FOREIGN KEY ("source_product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;
