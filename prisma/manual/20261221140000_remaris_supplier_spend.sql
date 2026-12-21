-- Monthly Remaris supplier spending: individual invoices/primke and monthly totals.
-- Additive. Safe before deploy. Enables RLS on RemarisSupplierSpend without policies or FORCE.
-- Records the Prisma migration if missing.
-- Alternative: npx prisma migrate resolve --applied 20261221140000_remaris_supplier_spend

CREATE TABLE IF NOT EXISTS "RemarisSupplierSpend" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "supplierId" TEXT,
    "supplierName" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "entryDate" TIMESTAMP(3) NOT NULL,
    "documentNumber" TEXT NOT NULL,
    "documentType" TEXT NOT NULL DEFAULT 'PRIMKA',
    "warehouseGroup" TEXT,
    "netAmount" DECIMAL(12,2) NOT NULL,
    "vatAmount" DECIMAL(12,2) NOT NULL,
    "grossAmount" DECIMAL(12,2) NOT NULL,
    "notes" TEXT,
    "source" TEXT NOT NULL DEFAULT 'REMARIS_AUTO',
    "sourceRef" TEXT,
    "importedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "RemarisSupplierSpend_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "RemarisSupplierSpend_companyId_year_month_idx" ON "RemarisSupplierSpend"("companyId", "year", "month");
CREATE INDEX IF NOT EXISTS "RemarisSupplierSpend_companyId_supplierName_idx" ON "RemarisSupplierSpend"("companyId", "supplierName");
CREATE UNIQUE INDEX IF NOT EXISTS "RemarisSupplierSpend_companyId_year_month_sourceRef_key" ON "RemarisSupplierSpend"("companyId", "year", "month", "sourceRef");

DO $$ BEGIN ALTER TABLE "RemarisSupplierSpend" ADD CONSTRAINT "RemarisSupplierSpend_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "RemarisSupplierSpend" ADD CONSTRAINT "RemarisSupplierSpend_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "RemarisSupplierSpend" ADD CONSTRAINT "RemarisSupplierSpend_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "RemarisSupplierSpend" ENABLE ROW LEVEL SECURITY;

INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "logs", "rolled_back_at", "started_at", "applied_steps_count")
SELECT gen_random_uuid()::text, '2898be2dc84bbf18bfd39636e8616ba6dc34bd5048a9aaf3ea7ee7d7b26ed7f5', NOW(), '20261221140000_remaris_supplier_spend', NULL, NULL, NOW(), 1
WHERE NOT EXISTS (SELECT 1 FROM "_prisma_migrations" WHERE "migration_name" = '20261221140000_remaris_supplier_spend');
