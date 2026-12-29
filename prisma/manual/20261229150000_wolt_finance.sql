-- Wolt 5-day settlement finance. Additive. Safe before deploy.
-- Enables RLS on the new tables without policies or FORCE.
-- Records the Prisma migration if missing. Does not insert settlement data.
-- Alternative: npx prisma migrate resolve --applied 20261229150000_wolt_finance

-- Wolt 5-day settlement finance: periods, invoice lines, payout corrections, orders, commission notices, gaps.
-- Additive. Safe before deploy. Enables RLS on the new tables without policies or FORCE.
-- Does not insert settlement data.

CREATE TABLE IF NOT EXISTS "WoltSettlementPeriod" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "locationId" TEXT,
    "periodKey" TEXT NOT NULL,
    "brandWolt" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'EUR',
    "periodFrom" DATE NOT NULL,
    "periodTo" DATE NOT NULL,
    "payoutDocumentDate" DATE,
    "grossSalesBeforeMerchantDiscounts" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "merchantDiscountsGross" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "merchantDiscountsNet" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "grossSales" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "grossSalesNet" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "grossSalesVat" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "payoutCorrections" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "correctionsAdditionsGross" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "correctionsDeductionsGross" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "woltInvoiceDeducted" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "netPayout" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "payoutGmailMessageIds" JSONB,
    "payoutAttachments" JSONB,
    "invoiceDocumentNumber" TEXT,
    "invoiceDocumentDate" DATE,
    "invoiceDueDate" DATE,
    "invoicePaymentMethod" TEXT,
    "invoiceTotalNet" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "invoiceTotalVat" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "invoiceTotalGross" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "commissionNet" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "commissionVat" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "commissionGross" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "commissionBaseGross" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "transactionFeeNet" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "transactionFeeVat" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "transactionFeeGross" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "marketingAdsNet" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "marketingAdsVat" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "marketingAdsGross" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "equipmentTabletNet" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "equipmentTabletVat" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "equipmentTabletGross" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "additionalFeesNet" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "additionalFeesVat" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "additionalFeesGross" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "merchantCreditsNet" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "merchantCreditsVat" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "merchantCreditsGross" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "otherItemsNet" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "otherItemsGross" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "invoiceGmailMessageIds" JSONB,
    "invoiceAttachments" JSONB,
    "salesDocumentNumber" TEXT,
    "salesDocumentDate" DATE,
    "salesTotalGross" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "salesTotalNet" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "orderCount" INTEGER NOT NULL DEFAULT 0,
    "ordersWoltPlus" INTEGER NOT NULL DEFAULT 0,
    "ordersPickup" INTEGER NOT NULL DEFAULT 0,
    "vatSummary" JSONB,
    "adjustmentSections" JSONB,
    "prihodGrossSales" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "prihodCorrectionsAdditions" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "rashodCommissionNet" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "rashodCommissionGross" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "rashodTransactionFeeGross" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "rashodMarketingAdsGross" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "rashodEquipmentTabletGross" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "rashodAdditionalFeesGross" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "rashodMerchantCreditsGross" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "rashodCorrectionsDeductions" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "rashodWoltInvoiceTotalGross" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "effectiveCommissionPct" DECIMAL(8,4) NOT NULL DEFAULT 0,
    "validationOk" BOOLEAN NOT NULL DEFAULT false,
    "validationIssues" JSONB,
    "validationFormula" TEXT,
    "sourceGmailMessageIds" JSONB,
    "importedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WoltSettlementPeriod_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "WoltInvoiceLine" (
    "id" TEXT NOT NULL,
    "periodId" TEXT NOT NULL,
    "lineNo" INTEGER NOT NULL,
    "section" TEXT,
    "kind" TEXT NOT NULL,
    "description" TEXT,
    "ratePct" DECIMAL(8,4),
    "baseSalesGross" DECIMAL(12,2),
    "net" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "vatRatePct" DECIMAL(5,2) NOT NULL DEFAULT 25,
    "vat" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "gross" DECIMAL(12,2) NOT NULL DEFAULT 0,

    CONSTRAINT "WoltInvoiceLine_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "WoltPayoutCorrection" (
    "id" TEXT NOT NULL,
    "periodId" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "description" TEXT,
    "net" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "vat" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "gross" DECIMAL(12,2) NOT NULL DEFAULT 0,

    CONSTRAINT "WoltPayoutCorrection_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "WoltOrder" (
    "id" TEXT NOT NULL,
    "periodId" TEXT NOT NULL,
    "orderDate" DATE NOT NULL,
    "orderTime" TEXT,
    "seq" INTEGER NOT NULL,
    "woltPlus" BOOLEAN NOT NULL DEFAULT false,
    "woltOrderId" TEXT,
    "valueGross" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "valueNet" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "deliveryType" TEXT,

    CONSTRAINT "WoltOrder_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "WoltCommissionNotice" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "gmailMessageId" TEXT NOT NULL,
    "emailDate" TIMESTAMP(3),
    "subject" TEXT,
    "venue" TEXT,
    "menuItem" TEXT,
    "rateFromPct" DECIMAL(8,4),
    "rateToPct" DECIMAL(8,4),
    "effectiveFromText" TEXT,
    "woltPlusChange" TEXT,
    "text" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WoltCommissionNotice_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "WoltSettlementGap" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "brandWolt" TEXT NOT NULL,
    "brand" TEXT NOT NULL,
    "missingFrom" DATE NOT NULL,
    "missingTo" DATE NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WoltSettlementGap_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "WoltSettlementPeriod_brandId_periodFrom_periodTo_key" ON "WoltSettlementPeriod"("brandId", "periodFrom", "periodTo");
CREATE INDEX IF NOT EXISTS "WoltSettlementPeriod_companyId_periodTo_idx" ON "WoltSettlementPeriod"("companyId", "periodTo");
CREATE INDEX IF NOT EXISTS "WoltSettlementPeriod_companyId_month_idx" ON "WoltSettlementPeriod"("companyId", "month");
CREATE INDEX IF NOT EXISTS "WoltSettlementPeriod_companyId_periodKey_idx" ON "WoltSettlementPeriod"("companyId", "periodKey");
CREATE INDEX IF NOT EXISTS "WoltSettlementPeriod_brandId_periodFrom_idx" ON "WoltSettlementPeriod"("brandId", "periodFrom");
CREATE INDEX IF NOT EXISTS "WoltSettlementPeriod_locationId_idx" ON "WoltSettlementPeriod"("locationId");

CREATE UNIQUE INDEX IF NOT EXISTS "WoltInvoiceLine_periodId_lineNo_key" ON "WoltInvoiceLine"("periodId", "lineNo");
CREATE INDEX IF NOT EXISTS "WoltInvoiceLine_periodId_kind_idx" ON "WoltInvoiceLine"("periodId", "kind");

CREATE INDEX IF NOT EXISTS "WoltPayoutCorrection_periodId_sortOrder_idx" ON "WoltPayoutCorrection"("periodId", "sortOrder");

CREATE UNIQUE INDEX IF NOT EXISTS "WoltOrder_periodId_seq_key" ON "WoltOrder"("periodId", "seq");
CREATE INDEX IF NOT EXISTS "WoltOrder_periodId_orderDate_idx" ON "WoltOrder"("periodId", "orderDate");
CREATE INDEX IF NOT EXISTS "WoltOrder_woltOrderId_idx" ON "WoltOrder"("woltOrderId");

CREATE UNIQUE INDEX IF NOT EXISTS "WoltCommissionNotice_companyId_gmailMessageId_key" ON "WoltCommissionNotice"("companyId", "gmailMessageId");
CREATE INDEX IF NOT EXISTS "WoltCommissionNotice_companyId_emailDate_idx" ON "WoltCommissionNotice"("companyId", "emailDate");

CREATE UNIQUE INDEX IF NOT EXISTS "WoltSettlementGap_companyId_brandWolt_missingFrom_missingTo_key" ON "WoltSettlementGap"("companyId", "brandWolt", "missingFrom", "missingTo");
CREATE INDEX IF NOT EXISTS "WoltSettlementGap_companyId_missingFrom_idx" ON "WoltSettlementGap"("companyId", "missingFrom");

DO $$ BEGIN ALTER TABLE "WoltSettlementPeriod" ADD CONSTRAINT "WoltSettlementPeriod_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "WoltSettlementPeriod" ADD CONSTRAINT "WoltSettlementPeriod_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "WoltBrand"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "WoltSettlementPeriod" ADD CONSTRAINT "WoltSettlementPeriod_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "WoltInvoiceLine" ADD CONSTRAINT "WoltInvoiceLine_periodId_fkey" FOREIGN KEY ("periodId") REFERENCES "WoltSettlementPeriod"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "WoltPayoutCorrection" ADD CONSTRAINT "WoltPayoutCorrection_periodId_fkey" FOREIGN KEY ("periodId") REFERENCES "WoltSettlementPeriod"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "WoltOrder" ADD CONSTRAINT "WoltOrder_periodId_fkey" FOREIGN KEY ("periodId") REFERENCES "WoltSettlementPeriod"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "WoltCommissionNotice" ADD CONSTRAINT "WoltCommissionNotice_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "WoltSettlementGap" ADD CONSTRAINT "WoltSettlementGap_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "WoltSettlementPeriod" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "WoltInvoiceLine" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "WoltPayoutCorrection" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "WoltOrder" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "WoltCommissionNotice" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "WoltSettlementGap" ENABLE ROW LEVEL SECURITY;

INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "logs", "rolled_back_at", "started_at", "applied_steps_count")
SELECT gen_random_uuid()::text, '9e4dbee2b802dfb9b056cf1280fc9f2c91ecee82d652ecb7e29696aaa2de9944', NOW(), '20261229150000_wolt_finance', NULL, NULL, NOW(), 1
WHERE NOT EXISTS (SELECT 1 FROM "_prisma_migrations" WHERE "migration_name" = '20261229150000_wolt_finance');
