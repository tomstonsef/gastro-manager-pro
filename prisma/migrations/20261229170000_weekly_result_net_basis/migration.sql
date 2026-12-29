-- Weekly result net basis: purchase VAT split flag, company estimated purchase VAT rate, fixed-cost VAT deductibility.
-- Additive. Safe before deploy.

ALTER TABLE "Company" ADD COLUMN IF NOT EXISTS "purchaseVatRatePct" DECIMAL(5,2);

ALTER TABLE "RemarisSupplierSpend" ADD COLUMN IF NOT EXISTS "vatSplitKnown" BOOLEAN NOT NULL DEFAULT false;
UPDATE "RemarisSupplierSpend"
SET "vatSplitKnown" = true
WHERE "vatAmount" <> 0 OR "netAmount" <> "grossAmount";

ALTER TABLE "FixedCost" ADD COLUMN IF NOT EXISTS "vatDeductible" BOOLEAN NOT NULL DEFAULT true;
UPDATE "FixedCost"
SET "vatDeductible" = false
WHERE "category" IN ('KREDIT', 'OSTALO');
