-- Retail store R-1 receipts (slinavci) with Remaris draft tracking.
-- Additive. Safe before deploy.

DO $$ BEGIN CREATE TYPE "RetailReceiptStatus" AS ENUM ('PENDING_REMARIS', 'DRAFT_IN_REMARIS', 'POSTED', 'NEEDS_REVIEW'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "RetailReceipt" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "locationId" TEXT,
    "uploadedById" TEXT,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "storageKey" TEXT NOT NULL,
    "status" "RetailReceiptStatus" NOT NULL DEFAULT 'PENDING_REMARIS',
    "remarisDocNumber" TEXT,
    "reviewNote" TEXT,
    "processedAt" TIMESTAMP(3),
    "supplierName" TEXT,
    "receiptDate" TIMESTAMP(3),
    "invoiceNumber" TEXT,
    "paymentMethod" TEXT,
    "isR1Verified" BOOLEAN,
    "netAmount" DECIMAL(12,2),
    "vatAmount" DECIMAL(12,2),
    "grossAmount" DECIMAL(12,2),
    "itemsJson" JSONB,
    "webhookSentAt" TIMESTAMP(3),
    "webhookError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RetailReceipt_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "RetailReceipt_companyId_createdAt_idx" ON "RetailReceipt"("companyId", "createdAt");
CREATE INDEX IF NOT EXISTS "RetailReceipt_companyId_status_idx" ON "RetailReceipt"("companyId", "status");
CREATE INDEX IF NOT EXISTS "RetailReceipt_locationId_idx" ON "RetailReceipt"("locationId");
CREATE INDEX IF NOT EXISTS "RetailReceipt_uploadedById_idx" ON "RetailReceipt"("uploadedById");

DO $$ BEGIN ALTER TABLE "RetailReceipt" ADD CONSTRAINT "RetailReceipt_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "RetailReceipt" ADD CONSTRAINT "RetailReceipt_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "RetailReceipt" ADD CONSTRAINT "RetailReceipt_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "RetailReceipt" ENABLE ROW LEVEL SECURITY;
