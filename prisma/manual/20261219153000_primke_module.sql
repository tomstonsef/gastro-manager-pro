-- Primke (goods receipts) with owner/manager approval before warehouse booking.
-- Additive. Safe before deploy. Enables RLS on GoodsReceipt and GoodsReceiptItem
-- without policies or FORCE. Records the Prisma migration if missing.
-- Remaris warehouse groups stay as InventoryItem.category strings.
-- Alternative: npx prisma migrate resolve --applied 20261219153000_primke_module

DO $$ BEGIN CREATE TYPE "GoodsReceiptStatus" AS ENUM ('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'BOOKED', 'REJECTED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "GoodsReceipt" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "locationId" TEXT NOT NULL,
  "supplierId" TEXT,
  "supplierName" TEXT,
  "receiptNumber" TEXT NOT NULL,
  "receiptDate" DATE NOT NULL,
  "invoiceNumber" TEXT,
  "invoiceDate" DATE,
  "status" "GoodsReceiptStatus" NOT NULL DEFAULT 'DRAFT',
  "totalNet" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "totalVat" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "totalGross" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "notes" TEXT,
  "documentId" TEXT,
  "createdById" TEXT,
  "approvedById" TEXT,
  "approvedAt" TIMESTAMP(3),
  "rejectedById" TEXT,
  "rejectedAt" TIMESTAMP(3),
  "rejectionReason" TEXT,
  "bookedById" TEXT,
  "bookedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "GoodsReceipt_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "GoodsReceiptItem" (
  "id" TEXT NOT NULL,
  "receiptId" TEXT NOT NULL,
  "itemName" TEXT NOT NULL,
  "inventoryItemId" TEXT,
  "category" TEXT,
  "quantity" DECIMAL(12,3) NOT NULL,
  "unit" TEXT NOT NULL,
  "unitPrice" DECIMAL(12,4) NOT NULL,
  "vatRate" DECIMAL(5,2) NOT NULL DEFAULT 25,
  "lineNet" DECIMAL(12,2) NOT NULL,
  "lineVat" DECIMAL(12,2) NOT NULL,
  "lineGross" DECIMAL(12,2) NOT NULL,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "GoodsReceiptItem_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "StockMovement" ADD COLUMN IF NOT EXISTS "goodsReceiptId" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "GoodsReceipt_companyId_receiptNumber_key" ON "GoodsReceipt"("companyId", "receiptNumber");
CREATE INDEX IF NOT EXISTS "GoodsReceipt_companyId_status_idx" ON "GoodsReceipt"("companyId", "status");
CREATE INDEX IF NOT EXISTS "GoodsReceipt_companyId_receiptDate_idx" ON "GoodsReceipt"("companyId", "receiptDate");
CREATE INDEX IF NOT EXISTS "GoodsReceipt_locationId_receiptDate_idx" ON "GoodsReceipt"("locationId", "receiptDate");
CREATE INDEX IF NOT EXISTS "GoodsReceipt_supplierId_idx" ON "GoodsReceipt"("supplierId");
CREATE INDEX IF NOT EXISTS "GoodsReceipt_documentId_idx" ON "GoodsReceipt"("documentId");
CREATE INDEX IF NOT EXISTS "GoodsReceiptItem_receiptId_sortOrder_idx" ON "GoodsReceiptItem"("receiptId", "sortOrder");
CREATE INDEX IF NOT EXISTS "GoodsReceiptItem_inventoryItemId_idx" ON "GoodsReceiptItem"("inventoryItemId");
CREATE INDEX IF NOT EXISTS "StockMovement_goodsReceiptId_idx" ON "StockMovement"("goodsReceiptId");

DO $$ BEGIN ALTER TABLE "GoodsReceipt" ADD CONSTRAINT "GoodsReceipt_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "GoodsReceipt" ADD CONSTRAINT "GoodsReceipt_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "GoodsReceipt" ADD CONSTRAINT "GoodsReceipt_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "GoodsReceipt" ADD CONSTRAINT "GoodsReceipt_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "Document"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "GoodsReceipt" ADD CONSTRAINT "GoodsReceipt_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "GoodsReceipt" ADD CONSTRAINT "GoodsReceipt_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "GoodsReceipt" ADD CONSTRAINT "GoodsReceipt_rejectedById_fkey" FOREIGN KEY ("rejectedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "GoodsReceipt" ADD CONSTRAINT "GoodsReceipt_bookedById_fkey" FOREIGN KEY ("bookedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "GoodsReceiptItem" ADD CONSTRAINT "GoodsReceiptItem_receiptId_fkey" FOREIGN KEY ("receiptId") REFERENCES "GoodsReceipt"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "GoodsReceiptItem" ADD CONSTRAINT "GoodsReceiptItem_inventoryItemId_fkey" FOREIGN KEY ("inventoryItemId") REFERENCES "InventoryItem"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_goodsReceiptId_fkey" FOREIGN KEY ("goodsReceiptId") REFERENCES "GoodsReceipt"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "GoodsReceipt" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "GoodsReceiptItem" ENABLE ROW LEVEL SECURITY;

INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "logs", "rolled_back_at", "started_at", "applied_steps_count")
SELECT gen_random_uuid()::text, '601d3b0d4ffe590ef0027a1cbc7b2823fd95cab3af26338e58694300853811b9', NOW(), '20261219153000_primke_module', NULL, NULL, NOW(), 1
WHERE NOT EXISTS (SELECT 1 FROM "_prisma_migrations" WHERE "migration_name" = '20261219153000_primke_module');
