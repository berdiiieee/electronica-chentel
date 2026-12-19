-- CreateTable
CREATE TABLE "clients" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "email" TEXT,
    "address" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "clients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "service_notes" (
    "id" TEXT NOT NULL,
    "ticketNumber" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deviceType" TEXT,
    "brand" TEXT NOT NULL,
    "model" TEXT,
    "serialNumber" TEXT,
    "defect" TEXT NOT NULL,
    "notes" TEXT,
    "estimated_cost" DECIMAL(65,30),
    "final_cost" DECIMAL(65,30),
    "status" TEXT NOT NULL DEFAULT 'pending',
    "rework" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "clientId" TEXT NOT NULL,

    CONSTRAINT "service_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "warranties" (
    "id" TEXT NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endDate" TIMESTAMP(3) NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "serviceNoteId" TEXT NOT NULL,

    CONSTRAINT "warranties_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "part_trackings" (
    "id" TEXT NOT NULL,
    "partName" TEXT NOT NULL,
    "supplier" TEXT NOT NULL,
    "url" TEXT,
    "trackingNumber" TEXT,
    "cost" DECIMAL(65,30),
    "status" TEXT NOT NULL DEFAULT 'ordered',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "serviceNoteId" TEXT NOT NULL,

    CONSTRAINT "part_trackings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refurbished_units" (
    "id" TEXT NOT NULL,
    "equipmentDesc" TEXT NOT NULL,
    "purchaseDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "purchaseCost" DECIMAL(65,30) NOT NULL,
    "totalPartsCost" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "totalInvestment" DECIMAL(65,30) NOT NULL,
    "salePrice" DECIMAL(65,30),
    "netProfit" DECIMAL(65,30),
    "status" TEXT NOT NULL DEFAULT 'in_progress',
    "saleDate" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "clientId" TEXT,

    CONSTRAINT "refurbished_units_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refurbished_parts" (
    "id" TEXT NOT NULL,
    "partName" TEXT NOT NULL,
    "cost" DECIMAL(65,30) NOT NULL,
    "supplier" TEXT,
    "url" TEXT,
    "trackingNumber" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "refurbishedUnitId" TEXT NOT NULL,

    CONSTRAINT "refurbished_parts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "scrap_parts" (
    "id" TEXT NOT NULL,
    "sourceDevice" TEXT NOT NULL,
    "partName" TEXT NOT NULL,
    "partType" TEXT,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "location" TEXT,
    "condition" TEXT,
    "dateExtracted" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "scrap_parts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "whatsapp_messages" (
    "id" TEXT NOT NULL,
    "to" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "sentAt" TIMESTAMP(3),
    "error_message" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "serviceNoteId" TEXT NOT NULL,

    CONSTRAINT "whatsapp_messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "service_notes_ticketNumber_key" ON "service_notes"("ticketNumber");

-- CreateIndex
CREATE UNIQUE INDEX "warranties_serviceNoteId_key" ON "warranties"("serviceNoteId");

-- AddForeignKey
ALTER TABLE "service_notes" ADD CONSTRAINT "service_notes_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warranties" ADD CONSTRAINT "warranties_serviceNoteId_fkey" FOREIGN KEY ("serviceNoteId") REFERENCES "service_notes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "part_trackings" ADD CONSTRAINT "part_trackings_serviceNoteId_fkey" FOREIGN KEY ("serviceNoteId") REFERENCES "service_notes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refurbished_units" ADD CONSTRAINT "refurbished_units_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refurbished_parts" ADD CONSTRAINT "refurbished_parts_refurbishedUnitId_fkey" FOREIGN KEY ("refurbishedUnitId") REFERENCES "refurbished_units"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "whatsapp_messages" ADD CONSTRAINT "whatsapp_messages_serviceNoteId_fkey" FOREIGN KEY ("serviceNoteId") REFERENCES "service_notes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
