-- Weekly result net basis: purchase VAT split flag, company estimated purchase VAT rate, fixed-cost VAT deductibility.
-- Additive. Safe before deploy. Records the Prisma migration if missing.
-- Alternative: npx prisma migrate resolve --applied 20261229170000_weekly_result_net_basis
-- Do not rewrite RemarisSupplierSpend amounts. Existing grossAmount/netAmount values from Remaris Ukupno are NET (bez PDV-a).
-- vatSplitKnown stays false until a real vatAmount is imported.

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
SELECT gen_random_uuid()::text, 'b3721b9bcc4232e3af77b9b48f84a4c776594cad861692d2dc6f81b51bed0b91', NOW(), '20261229170000_weekly_result_net_basis', NULL, NULL, NOW(), 1
WHERE NOT EXISTS (SELECT 1 FROM "_prisma_migrations" WHERE "migration_name" = '20261229170000_weekly_result_net_basis');
