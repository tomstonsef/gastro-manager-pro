-- Phase 3: allergens, eRacun import, weekly alert settings.
-- Additive. Safe before deploy. Enables RLS on the new tables without policies or FORCE.
-- Records the Prisma migration if missing.
-- Apply after prisma/manual/20261229200000_phase2_ops.sql.
-- Alternative: npx prisma migrate resolve --applied 20261229210000_phase3_ops
-- Does not insert allergens, invoices or production data.
-- Owner applies this file in the Supabase SQL editor. Do not import production data from CI.

-- Phase 3: menu engineering support tables, EU allergens, eRacun import, weekly alert settings.
-- Does not insert production data.

DO $$ BEGIN CREATE TYPE "EuAllergen" AS ENUM ('GLUTEN', 'CRUSTACEANS', 'EGGS', 'FISH', 'PEANUTS', 'SOY', 'MILK', 'NUTS', 'CELERY', 'MUSTARD', 'SESAME', 'SULPHITES', 'LUPIN', 'MOLLUSCS'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "EInvoiceMatchStatus" AS ENUM ('NEW', 'MATCHED_SPEND', 'MATCHED_RECEIPT', 'DUPLICATE', 'IMPORTED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "EInvoiceDocumentType" AS ENUM ('INVOICE', 'CREDIT_NOTE'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "Phase3Settings" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "labourTargetPct" DECIMAL(5,2) NOT NULL DEFAULT 30,
    "foodCostVarianceAlertEur" DECIMAL(12,2) NOT NULL DEFAULT 50,
    "wasteAlertEur" DECIMAL(12,2) NOT NULL DEFAULT 30,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Phase3Settings_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "IngredientAllergen" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "ingredientId" TEXT NOT NULL,
    "allergen" "EuAllergen" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "IngredientAllergen_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "EInvoice" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "documentType" "EInvoiceDocumentType" NOT NULL DEFAULT 'INVOICE',
    "supplierOib" TEXT NOT NULL DEFAULT '',
    "supplierName" TEXT NOT NULL,
    "invoiceNumber" TEXT NOT NULL,
    "issueDate" DATE NOT NULL,
    "dueDate" DATE,
    "currency" TEXT NOT NULL DEFAULT 'EUR',
    "netAmount" DECIMAL(12,2) NOT NULL,
    "vatAmount" DECIMAL(12,2) NOT NULL,
    "grossAmount" DECIMAL(12,2) NOT NULL,
    "xmlSha256" TEXT NOT NULL,
    "matchStatus" "EInvoiceMatchStatus" NOT NULL DEFAULT 'NEW',
    "matchedSpendId" TEXT,
    "matchedReceiptId" TEXT,
    "purchaseLinesImported" BOOLEAN NOT NULL DEFAULT false,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "EInvoice_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "EInvoiceLine" (
    "id" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "lineIndex" INTEGER NOT NULL,
    "articleName" TEXT NOT NULL,
    "quantity" DECIMAL(12,4) NOT NULL,
    "unitPriceNet" DECIMAL(12,4) NOT NULL,
    "lineTotalNet" DECIMAL(12,2) NOT NULL,
    "vatRatePct" DECIMAL(5,2) NOT NULL,
    "vatAmount" DECIMAL(12,2) NOT NULL,
    CONSTRAINT "EInvoiceLine_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "EInvoiceVat" (
    "id" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "vatRatePct" DECIMAL(5,2) NOT NULL,
    "taxableAmount" DECIMAL(12,2) NOT NULL,
    "taxAmount" DECIMAL(12,2) NOT NULL,
    CONSTRAINT "EInvoiceVat_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "Phase3Settings_companyId_key" ON "Phase3Settings"("companyId");
CREATE UNIQUE INDEX IF NOT EXISTS "IngredientAllergen_ingredientId_allergen_key" ON "IngredientAllergen"("ingredientId", "allergen");
CREATE INDEX IF NOT EXISTS "IngredientAllergen_companyId_allergen_idx" ON "IngredientAllergen"("companyId", "allergen");
CREATE UNIQUE INDEX IF NOT EXISTS "EInvoice_companyId_xmlSha256_key" ON "EInvoice"("companyId", "xmlSha256");
CREATE UNIQUE INDEX IF NOT EXISTS "EInvoice_companyId_supplierOib_invoiceNumber_documentType_key" ON "EInvoice"("companyId", "supplierOib", "invoiceNumber", "documentType");
CREATE INDEX IF NOT EXISTS "EInvoice_companyId_issueDate_idx" ON "EInvoice"("companyId", "issueDate");
CREATE INDEX IF NOT EXISTS "EInvoice_companyId_matchStatus_idx" ON "EInvoice"("companyId", "matchStatus");
CREATE UNIQUE INDEX IF NOT EXISTS "EInvoiceLine_invoiceId_lineIndex_key" ON "EInvoiceLine"("invoiceId", "lineIndex");
CREATE INDEX IF NOT EXISTS "EInvoiceVat_invoiceId_idx" ON "EInvoiceVat"("invoiceId");

DO $$ BEGIN ALTER TABLE "Phase3Settings" ADD CONSTRAINT "Phase3Settings_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "IngredientAllergen" ADD CONSTRAINT "IngredientAllergen_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "IngredientAllergen" ADD CONSTRAINT "IngredientAllergen_ingredientId_fkey" FOREIGN KEY ("ingredientId") REFERENCES "FoodIngredient"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "EInvoice" ADD CONSTRAINT "EInvoice_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "EInvoiceLine" ADD CONSTRAINT "EInvoiceLine_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "EInvoice"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "EInvoiceVat" ADD CONSTRAINT "EInvoiceVat_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "EInvoice"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "Phase3Settings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "IngredientAllergen" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "EInvoice" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "EInvoiceLine" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "EInvoiceVat" ENABLE ROW LEVEL SECURITY;

INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "logs", "rolled_back_at", "started_at", "applied_steps_count")
SELECT gen_random_uuid()::text, '97fed8db60237a394282056fa484a8f78447d0d9966115df0b2c6ca749f20664', NOW(), '20261229210000_phase3_ops', NULL, NULL, NOW(), 1
WHERE NOT EXISTS (SELECT 1 FROM "_prisma_migrations" WHERE "migration_name" = '20261229210000_phase3_ops');
