-- Weekly result: Remaris daily till turnover, object mapping, fixed costs, payroll month overrides, Wolt-in-Remaris flag.
-- Additive. Safe before deploy. Enables RLS on the new tables without policies or FORCE.
-- Records the Prisma migration if missing.
-- Alternative: npx prisma migrate resolve --applied 20261229160000_weekly_result
-- Does not insert sales, costs or payroll rows.

ALTER TABLE "Company" ADD COLUMN IF NOT EXISTS "woltSalesAlreadyInRemaris" BOOLEAN NOT NULL DEFAULT true;

DO $$ BEGIN CREATE TYPE "FixedCostCategory" AS ENUM ('NAJAM', 'REZIJE_STRUJA', 'REZIJE_VODA', 'REZIJE_PLIN', 'REZIJE_OSTALO', 'KNJIGOVODSTVO', 'LEASING', 'KREDIT', 'OSTALO'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "FixedCostFrequency" AS ENUM ('MONTHLY', 'QUARTERLY', 'YEARLY', 'ONE_OFF'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "RemarisDailySales" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "locationId" TEXT,
    "objectName" TEXT NOT NULL,
    "register" TEXT NOT NULL DEFAULT '',
    "date" DATE NOT NULL,
    "paymentType" TEXT NOT NULL DEFAULT '',
    "receiptCount" INTEGER NOT NULL DEFAULT 0,
    "netAmount" DECIMAL(12,2) NOT NULL,
    "vatAmount" DECIMAL(12,2) NOT NULL,
    "pnpAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "grossAmount" DECIMAL(12,2) NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'REMARIS_IMPORT',
    "sourceRef" TEXT NOT NULL DEFAULT '',
    "importedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "RemarisDailySales_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "RemarisObjectMap" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "objectName" TEXT NOT NULL,
    "locationId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "RemarisObjectMap_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "FixedCost" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "locationId" TEXT,
    "category" "FixedCostCategory" NOT NULL,
    "name" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "vatAmount" DECIMAL(12,2),
    "frequency" "FixedCostFrequency" NOT NULL,
    "validFrom" DATE NOT NULL,
    "validTo" DATE,
    "note" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "FixedCost_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "PayrollMonthOverride" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "locationId" TEXT,
    "locationKey" TEXT NOT NULL DEFAULT '',
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "note" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PayrollMonthOverride_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "RemarisDailySales_companyId_date_objectName_register_paymentType_sourceRef_key" ON "RemarisDailySales"("companyId", "date", "objectName", "register", "paymentType", "sourceRef");
CREATE INDEX IF NOT EXISTS "RemarisDailySales_companyId_date_idx" ON "RemarisDailySales"("companyId", "date");
CREATE INDEX IF NOT EXISTS "RemarisDailySales_locationId_date_idx" ON "RemarisDailySales"("locationId", "date");
CREATE INDEX IF NOT EXISTS "RemarisDailySales_companyId_paymentType_idx" ON "RemarisDailySales"("companyId", "paymentType");
CREATE UNIQUE INDEX IF NOT EXISTS "RemarisObjectMap_companyId_objectName_key" ON "RemarisObjectMap"("companyId", "objectName");
CREATE INDEX IF NOT EXISTS "RemarisObjectMap_locationId_idx" ON "RemarisObjectMap"("locationId");
CREATE INDEX IF NOT EXISTS "FixedCost_companyId_validFrom_idx" ON "FixedCost"("companyId", "validFrom");
CREATE INDEX IF NOT EXISTS "FixedCost_locationId_idx" ON "FixedCost"("locationId");
CREATE UNIQUE INDEX IF NOT EXISTS "PayrollMonthOverride_companyId_locationKey_year_month_key" ON "PayrollMonthOverride"("companyId", "locationKey", "year", "month");
CREATE INDEX IF NOT EXISTS "PayrollMonthOverride_companyId_year_month_idx" ON "PayrollMonthOverride"("companyId", "year", "month");

DO $$ BEGIN ALTER TABLE "RemarisDailySales" ADD CONSTRAINT "RemarisDailySales_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "RemarisDailySales" ADD CONSTRAINT "RemarisDailySales_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "RemarisDailySales" ADD CONSTRAINT "RemarisDailySales_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "RemarisObjectMap" ADD CONSTRAINT "RemarisObjectMap_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "RemarisObjectMap" ADD CONSTRAINT "RemarisObjectMap_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "FixedCost" ADD CONSTRAINT "FixedCost_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "FixedCost" ADD CONSTRAINT "FixedCost_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "FixedCost" ADD CONSTRAINT "FixedCost_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "PayrollMonthOverride" ADD CONSTRAINT "PayrollMonthOverride_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "PayrollMonthOverride" ADD CONSTRAINT "PayrollMonthOverride_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "PayrollMonthOverride" ADD CONSTRAINT "PayrollMonthOverride_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "RemarisDailySales" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "RemarisObjectMap" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "FixedCost" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PayrollMonthOverride" ENABLE ROW LEVEL SECURITY;

INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "logs", "rolled_back_at", "started_at", "applied_steps_count")
SELECT gen_random_uuid()::text, '413b5101beb3b7341d6c7a443b52419e277d3ad30cf7cbbb8db3432fb2d3aac2', NOW(), '20261229160000_weekly_result', NULL, NULL, NOW(), 1
WHERE NOT EXISTS (SELECT 1 FROM "_prisma_migrations" WHERE "migration_name" = '20261229160000_weekly_result');
