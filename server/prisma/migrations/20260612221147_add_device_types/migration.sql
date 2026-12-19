-- CreateTable
CREATE TABLE "DeviceType" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "DeviceType_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "device_synonyms" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "deviceTypeId" TEXT NOT NULL,

    CONSTRAINT "device_synonyms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "device_brands" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "deviceTypeId" TEXT NOT NULL,

    CONSTRAINT "device_brands_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "device_defects" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "deviceTypeId" TEXT NOT NULL,

    CONSTRAINT "device_defects_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DeviceType_name_key" ON "DeviceType"("name");

-- CreateIndex
CREATE UNIQUE INDEX "device_synonyms_name_key" ON "device_synonyms"("name");

-- CreateIndex
CREATE UNIQUE INDEX "device_brands_deviceTypeId_name_key" ON "device_brands"("deviceTypeId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "device_defects_deviceTypeId_name_key" ON "device_defects"("deviceTypeId", "name");

-- AddForeignKey
ALTER TABLE "device_synonyms" ADD CONSTRAINT "device_synonyms_deviceTypeId_fkey" FOREIGN KEY ("deviceTypeId") REFERENCES "DeviceType"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "device_brands" ADD CONSTRAINT "device_brands_deviceTypeId_fkey" FOREIGN KEY ("deviceTypeId") REFERENCES "DeviceType"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "device_defects" ADD CONSTRAINT "device_defects_deviceTypeId_fkey" FOREIGN KEY ("deviceTypeId") REFERENCES "DeviceType"("id") ON DELETE CASCADE ON UPDATE CASCADE;
