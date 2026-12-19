/*
  Warnings:

  - You are about to drop the `part_trackings` table. If the table is not empty, all the data it contains will be lost.

*/
-- DropForeignKey
ALTER TABLE "part_trackings" DROP CONSTRAINT "part_trackings_serviceNoteId_fkey";

-- AlterTable
ALTER TABLE "products" ADD COLUMN     "sale_price" DECIMAL(65,30);

-- DropTable
DROP TABLE "part_trackings";
