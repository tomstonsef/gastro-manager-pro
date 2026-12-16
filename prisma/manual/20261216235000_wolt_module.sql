-- Wolt virtual brands and payout entries. Additive. Safe before deploy.
-- Enables RLS on WoltBrand and WoltEntry without policies or FORCE.
-- Records the Prisma migration if missing. Does not insert brands, orders, or revenue.

-- Wolt virtual brands and payout entries. Additive and safe to repeat.
-- RLS on the new tables only. No sample brands, orders, or revenue.

DO $$ BEGIN CREATE TYPE "WoltPayoutStatus" AS ENUM ('PENDING', 'PAID'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "WoltBrand" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "locationId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "logoKey" TEXT,
  "accentColor" TEXT,
  "woltVenueId" TEXT,
  "woltUrl" TEXT,
  "commissionRate" DECIMAL(5,2) NOT NULL DEFAULT 30.00,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "WoltBrand_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "WoltEntry" (
  "id" TEXT NOT NULL,
  "companyId" TEXT NOT NULL,
  "brandId" TEXT NOT NULL,
  "locationId" TEXT,
  "entryDate" DATE NOT NULL,
  "ordersCount" INTEGER NOT NULL DEFAULT 0,
  "grossSales" DECIMAL(10,2) NOT NULL DEFAULT 0,
  "commissionRate" DECIMAL(5,2) NOT NULL DEFAULT 30.00,
  "commissionAmount" DECIMAL(10,2) NOT NULL DEFAULT 0,
  "promoFee" DECIMAL(10,2) NOT NULL DEFAULT 0,
  "netPayout" DECIMAL(10,2) NOT NULL DEFAULT 0,
  "payoutStatus" "WoltPayoutStatus" NOT NULL DEFAULT 'PENDING',
  "note" TEXT,
  "createdById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "WoltEntry_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "WoltBrand_companyId_slug_key" ON "WoltBrand"("companyId", "slug");
CREATE INDEX IF NOT EXISTS "WoltBrand_companyId_isActive_idx" ON "WoltBrand"("companyId", "isActive");
CREATE INDEX IF NOT EXISTS "WoltBrand_locationId_idx" ON "WoltBrand"("locationId");
CREATE INDEX IF NOT EXISTS "WoltEntry_companyId_entryDate_idx" ON "WoltEntry"("companyId", "entryDate");
CREATE INDEX IF NOT EXISTS "WoltEntry_brandId_entryDate_idx" ON "WoltEntry"("brandId", "entryDate");
CREATE INDEX IF NOT EXISTS "WoltEntry_locationId_entryDate_idx" ON "WoltEntry"("locationId", "entryDate");
CREATE INDEX IF NOT EXISTS "WoltEntry_companyId_payoutStatus_idx" ON "WoltEntry"("companyId", "payoutStatus");

DO $$ BEGIN ALTER TABLE "WoltBrand" ADD CONSTRAINT "WoltBrand_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "WoltBrand" ADD CONSTRAINT "WoltBrand_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "WoltEntry" ADD CONSTRAINT "WoltEntry_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "WoltEntry" ADD CONSTRAINT "WoltEntry_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "WoltBrand"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "WoltEntry" ADD CONSTRAINT "WoltEntry_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "WoltEntry" ADD CONSTRAINT "WoltEntry_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "WoltBrand" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "WoltEntry" ENABLE ROW LEVEL SECURITY;

INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "logs", "rolled_back_at", "started_at", "applied_steps_count")
SELECT gen_random_uuid()::text, 'e158eded2cfd97573d8cf9b646bd3d186fa6509dd2f79fd856a2e8648cfea9e4', NOW(), '20261216235000_wolt_module', NULL, NULL, NOW(), 1
WHERE NOT EXISTS (SELECT 1 FROM "_prisma_migrations" WHERE "migration_name" = '20261216235000_wolt_module');
