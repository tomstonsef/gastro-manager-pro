-- Weekly result net basis: purchase VAT split flag, company estimated purchase VAT rate, fixed-cost VAT deductibility.
-- Additive. Safe before deploy. Records the Prisma migration if missing.
-- Alternative: npx prisma migrate resolve --applied 20261229170000_weekly_result_net_basis

ALTER TABLE "Company" ADD COLUMN IF NOT EXISTS "purchaseVatRatePct" DECIMAL(5,2);

ALTER TABLE "RemarisSupplierSpend" ADD COLUMN IF NOT EXISTS "vatSplitKnown" BOOLEAN NOT NULL DEFAULT false;
UPDATE "RemarisSupplierSpend"
SET "vatSplitKnown" = true
WHERE "vatAmount" <> 0 OR "netAmount" <> "grossAmount";

ALTER TABLE "FixedCost" ADD COLUMN IF NOT EXISTS "vatDeductible" BOOLEAN NOT NULL DEFAULT true;
UPDATE "FixedCost"
SET "vatDeductible" = false
WHERE "category" IN ('KREDIT', 'OSTALO');

INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "logs", "rolled_back_at", "started_at", "applied_steps_count")
SELECT gen_random_uuid()::text, '541db12a557fbeae5cedd8701d00d445c0da86e55bf8d5859d50f08d82f70fe7', NOW(), '20261229170000_weekly_result_net_basis', NULL, NULL, NOW(), 1
WHERE NOT EXISTS (SELECT 1 FROM "_prisma_migrations" WHERE "migration_name" = '20261229170000_weekly_result_net_basis');
