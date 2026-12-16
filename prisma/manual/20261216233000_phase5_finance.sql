-- Phase 5 finance and documents. Additive. Safe before deploy.
-- Enables RLS on FinanceEntry without policies or FORCE. Records the Prisma migration if missing.

-- Phase 5 finance and document fields. Additive and safe to repeat.
-- RLS on the new ledger only. Existing document rows stay valid.

DO $$ BEGIN CREATE TYPE "FinanceKind" AS ENUM ('INCOME', 'EXPENSE'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "FinanceCategory" AS ENUM ('DOBAVLJACI', 'NAJAM', 'REZIJE', 'PLACE', 'ODRZAVANJE', 'MARKETING', 'OSTALO', 'PRIHOD_KASA', 'PRIHOD_WOLT', 'PRIHOD_OSTALO'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "PaymentStatus" AS ENUM ('UNPAID', 'PAID'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TYPE "DocumentCategory" ADD VALUE IF NOT EXISTS 'SANITARNA';
ALTER TYPE "DocumentCategory" ADD VALUE IF NOT EXISTS 'UGOVOR_RAD';
ALTER TYPE "DocumentCategory" ADD VALUE IF NOT EXISTS 'UGOVOR_NAJAM';
ALTER TYPE "DocumentCategory" ADD VALUE IF NOT EXISTS 'UGOVOR_DOBAVLJAC';
ALTER TYPE "DocumentCategory" ADD VALUE IF NOT EXISTS 'RACUN_DOBAVLJAC';
ALTER TYPE "DocumentCategory" ADD VALUE IF NOT EXISTS 'REZIJE';
ALTER TYPE "DocumentCategory" ADD VALUE IF NOT EXISTS 'ATEST_DOZVOLA';
ALTER TYPE "DocumentCategory" ADD VALUE IF NOT EXISTS 'OSTALO';

ALTER TABLE "Document" ALTER COLUMN "fileName" DROP NOT NULL;
ALTER TABLE "Document" ALTER COLUMN "storagePath" DROP NOT NULL;
ALTER TABLE "Document" ALTER COLUMN "mimeType" DROP NOT NULL;
ALTER TABLE "Document" ALTER COLUMN "sizeBytes" DROP NOT NULL;
ALTER TABLE "Document" ADD COLUMN IF NOT EXISTS "supplierId" TEXT;
ALTER TABLE "Document" ADD COLUMN IF NOT EXISTS "documentNumber" TEXT;
ALTER TABLE "Document" ADD COLUMN IF NOT EXISTS "issueDate" DATE;
ALTER TABLE "Document" ADD COLUMN IF NOT EXISTS "notes" TEXT;

CREATE TABLE IF NOT EXISTS "FinanceEntry" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "locationId" TEXT NOT NULL,
  "kind" "FinanceKind" NOT NULL,
  "category" "FinanceCategory" NOT NULL,
  "occurredAt" DATE NOT NULL,
  "dueDate" DATE,
  "paymentStatus" "PaymentStatus" NOT NULL DEFAULT 'UNPAID',
  "paidAt" TIMESTAMP(3),
  "amountCents" INTEGER NOT NULL,
  "invoiceNumber" TEXT,
  "supplierId" TEXT,
  "documentId" TEXT,
  "title" TEXT NOT NULL,
  "notes" TEXT,
  "createdById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "FinanceEntry_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "FinanceEntry_companyId_occurredAt_idx" ON "FinanceEntry"("companyId", "occurredAt");
CREATE INDEX IF NOT EXISTS "FinanceEntry_companyId_paymentStatus_idx" ON "FinanceEntry"("companyId", "paymentStatus");
CREATE INDEX IF NOT EXISTS "FinanceEntry_locationId_occurredAt_idx" ON "FinanceEntry"("locationId", "occurredAt");
CREATE INDEX IF NOT EXISTS "FinanceEntry_supplierId_idx" ON "FinanceEntry"("supplierId");
CREATE INDEX IF NOT EXISTS "FinanceEntry_documentId_idx" ON "FinanceEntry"("documentId");
CREATE INDEX IF NOT EXISTS "Document_supplierId_idx" ON "Document"("supplierId");

DO $$ BEGIN ALTER TABLE "Document" ADD CONSTRAINT "Document_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "FinanceEntry" ADD CONSTRAINT "FinanceEntry_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "FinanceEntry" ADD CONSTRAINT "FinanceEntry_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "FinanceEntry" ADD CONSTRAINT "FinanceEntry_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "FinanceEntry" ADD CONSTRAINT "FinanceEntry_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "Document"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "FinanceEntry" ADD CONSTRAINT "FinanceEntry_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "FinanceEntry" ENABLE ROW LEVEL SECURITY;

INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "logs", "rolled_back_at", "started_at", "applied_steps_count")
SELECT gen_random_uuid()::text, 'd2e763ef812cf6bf4c70cf3157393ca4129f3ec0e0a956afb53c2fad4f217d04', NOW(), '20261216233000_phase5_finance', NULL, NULL, NOW(), 1
WHERE NOT EXISTS (SELECT 1 FROM "_prisma_migrations" WHERE "migration_name" = '20261216233000_phase5_finance');
