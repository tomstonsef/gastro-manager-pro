-- Phase 1 food cost: ingredients, recipes, Remaris articles and item sales, purchase lines, settings.
-- Additive. Safe before deploy. Enables RLS on the new tables without policies or FORCE.
-- Records the Prisma migration if missing.
-- Alternative: npx prisma migrate resolve --applied 20261229180000_phase1_food_cost
-- Does not insert ingredients, recipes, sales or purchase lines.
-- Owner applies this file in the Supabase SQL editor. Do not import production data from CI.

-- Phase 1 food cost: ingredients, recipes, Remaris articles and item sales, purchase lines, settings.
-- Additive. Safe before deploy. Enables RLS on the new tables without policies or FORCE.
-- Does not insert ingredients, recipes, sales or purchase lines.

DO $$ BEGIN CREATE TYPE "RecipeKind" AS ENUM ('DISH', 'SUBRECIPE'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "IngredientPriceSource" AS ENUM ('PRIMKA', 'MANUAL'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "FoodCostSettings" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "targetFoodCostPct" DECIMAL(5,2) NOT NULL DEFAULT 30,
    "priceAlertPct" DECIMAL(5,2) NOT NULL DEFAULT 5,
    "defaultFoodVatPct" DECIMAL(5,2) NOT NULL DEFAULT 13,
    "defaultDrinkVatPct" DECIMAL(5,2) NOT NULL DEFAULT 25,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "FoodCostSettings_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "FoodIngredient" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "groupName" TEXT NOT NULL DEFAULT 'Ostalo',
    "currentNetPrice" DECIMAL(12,4) NOT NULL DEFAULT 0,
    "priceSource" "IngredientPriceSource" NOT NULL DEFAULT 'PRIMKA',
    "priceLocked" BOOLEAN NOT NULL DEFAULT false,
    "lastPurchasePrice" DECIMAL(12,4),
    "lastPurchaseDate" DATE,
    "lastPurchaseSupplier" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "FoodIngredient_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "Recipe" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "brandId" TEXT,
    "brandKey" TEXT NOT NULL DEFAULT '',
    "name" TEXT NOT NULL,
    "kind" "RecipeKind" NOT NULL DEFAULT 'DISH',
    "yieldQty" DECIMAL(12,3) NOT NULL DEFAULT 1,
    "yieldUnit" TEXT NOT NULL DEFAULT 'porcija',
    "wastePct" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "vatRatePct" DECIMAL(5,2) NOT NULL DEFAULT 13,
    "sellingPriceGross" DECIMAL(12,2),
    "sellingPriceNet" DECIMAL(12,4),
    "targetFoodCostPct" DECIMAL(5,2),
    "notes" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Recipe_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "RecipeLine" (
    "id" TEXT NOT NULL,
    "recipeId" TEXT NOT NULL,
    "ingredientId" TEXT,
    "subRecipeId" TEXT,
    "quantity" DECIMAL(12,4) NOT NULL,
    "wastePct" DECIMAL(5,2),
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "RecipeLine_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "RemarisArticle" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "salesGroup" TEXT NOT NULL DEFAULT '',
    "taxGroup" TEXT NOT NULL DEFAULT '',
    "lastPriceGross" DECIMAL(12,4),
    "lastPriceNet" DECIMAL(12,4),
    "vatRatePct" DECIMAL(5,2) NOT NULL DEFAULT 13,
    "lastSoldOn" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "RemarisArticle_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "RemarisArticleMap" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "articleId" TEXT,
    "articleName" TEXT NOT NULL,
    "articleCode" TEXT NOT NULL DEFAULT '',
    "articleKey" TEXT NOT NULL,
    "recipeId" TEXT,
    "brandId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "RemarisArticleMap_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "RemarisItemSale" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "locationId" TEXT,
    "articleId" TEXT,
    "objectName" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "articleName" TEXT NOT NULL,
    "articleCode" TEXT NOT NULL DEFAULT '',
    "articleKey" TEXT NOT NULL,
    "salesGroup" TEXT NOT NULL DEFAULT '',
    "taxGroup" TEXT NOT NULL DEFAULT '',
    "paymentType" TEXT NOT NULL DEFAULT '',
    "vatRatePct" DECIMAL(5,2) NOT NULL DEFAULT 13,
    "quantity" DECIMAL(12,3) NOT NULL,
    "netAmount" DECIMAL(12,2) NOT NULL,
    "grossAmount" DECIMAL(12,2) NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'REMARIS_IMPORT',
    "sourceRef" TEXT NOT NULL DEFAULT '',
    "importedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "RemarisItemSale_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "PurchaseLine" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "warehouse" TEXT NOT NULL DEFAULT '',
    "documentDate" DATE NOT NULL,
    "documentNumber" TEXT NOT NULL,
    "supplierOib" TEXT NOT NULL DEFAULT '',
    "supplierName" TEXT NOT NULL,
    "supplierKey" TEXT NOT NULL,
    "articleName" TEXT NOT NULL,
    "articleKey" TEXT NOT NULL,
    "unitPriceNet" DECIMAL(12,4) NOT NULL,
    "quantity" DECIMAL(12,4) NOT NULL,
    "discountAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "lineTotalNet" DECIMAL(12,2) NOT NULL,
    "lineIndex" INTEGER NOT NULL,
    "paymentMethod" TEXT,
    "invoiceNumber" TEXT,
    "source" TEXT NOT NULL DEFAULT 'REMARIS_PRIMKA_LINES',
    "importedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PurchaseLine_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "FoodCostSettings_companyId_key" ON "FoodCostSettings"("companyId");
CREATE UNIQUE INDEX IF NOT EXISTS "FoodIngredient_companyId_nameKey_key" ON "FoodIngredient"("companyId", "nameKey");
CREATE INDEX IF NOT EXISTS "FoodIngredient_companyId_groupName_idx" ON "FoodIngredient"("companyId", "groupName");
CREATE UNIQUE INDEX IF NOT EXISTS "Recipe_companyId_brandKey_name_key" ON "Recipe"("companyId", "brandKey", "name");
CREATE INDEX IF NOT EXISTS "Recipe_companyId_kind_idx" ON "Recipe"("companyId", "kind");
CREATE INDEX IF NOT EXISTS "Recipe_brandId_idx" ON "Recipe"("brandId");
CREATE INDEX IF NOT EXISTS "RecipeLine_recipeId_sortOrder_idx" ON "RecipeLine"("recipeId", "sortOrder");
CREATE INDEX IF NOT EXISTS "RecipeLine_ingredientId_idx" ON "RecipeLine"("ingredientId");
CREATE INDEX IF NOT EXISTS "RecipeLine_subRecipeId_idx" ON "RecipeLine"("subRecipeId");
CREATE UNIQUE INDEX IF NOT EXISTS "RemarisArticle_companyId_code_key" ON "RemarisArticle"("companyId", "code");
CREATE INDEX IF NOT EXISTS "RemarisArticle_companyId_salesGroup_idx" ON "RemarisArticle"("companyId", "salesGroup");
CREATE UNIQUE INDEX IF NOT EXISTS "RemarisArticleMap_companyId_articleKey_key" ON "RemarisArticleMap"("companyId", "articleKey");
CREATE INDEX IF NOT EXISTS "RemarisArticleMap_recipeId_idx" ON "RemarisArticleMap"("recipeId");
CREATE INDEX IF NOT EXISTS "RemarisArticleMap_brandId_idx" ON "RemarisArticleMap"("brandId");
CREATE INDEX IF NOT EXISTS "RemarisArticleMap_articleId_idx" ON "RemarisArticleMap"("articleId");
CREATE UNIQUE INDEX IF NOT EXISTS "RemarisItemSale_companyId_date_objectName_articleCode_paymentType_key" ON "RemarisItemSale"("companyId", "date", "objectName", "articleCode", "paymentType");
CREATE INDEX IF NOT EXISTS "RemarisItemSale_companyId_date_idx" ON "RemarisItemSale"("companyId", "date");
CREATE INDEX IF NOT EXISTS "RemarisItemSale_locationId_date_idx" ON "RemarisItemSale"("locationId", "date");
CREATE INDEX IF NOT EXISTS "RemarisItemSale_companyId_articleKey_idx" ON "RemarisItemSale"("companyId", "articleKey");
CREATE INDEX IF NOT EXISTS "RemarisItemSale_companyId_paymentType_date_idx" ON "RemarisItemSale"("companyId", "paymentType", "date");
CREATE INDEX IF NOT EXISTS "RemarisItemSale_articleId_idx" ON "RemarisItemSale"("articleId");
CREATE UNIQUE INDEX IF NOT EXISTS "PurchaseLine_companyId_warehouse_documentDate_documentNumber_supplierKey_lineIndex_key" ON "PurchaseLine"("companyId", "warehouse", "documentDate", "documentNumber", "supplierKey", "lineIndex");
CREATE INDEX IF NOT EXISTS "PurchaseLine_companyId_documentDate_idx" ON "PurchaseLine"("companyId", "documentDate");
CREATE INDEX IF NOT EXISTS "PurchaseLine_companyId_articleKey_documentDate_idx" ON "PurchaseLine"("companyId", "articleKey", "documentDate");
CREATE INDEX IF NOT EXISTS "PurchaseLine_companyId_supplierKey_articleKey_idx" ON "PurchaseLine"("companyId", "supplierKey", "articleKey");

DO $$ BEGIN ALTER TABLE "FoodCostSettings" ADD CONSTRAINT "FoodCostSettings_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "FoodIngredient" ADD CONSTRAINT "FoodIngredient_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "Recipe" ADD CONSTRAINT "Recipe_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "Recipe" ADD CONSTRAINT "Recipe_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "WoltBrand"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "RecipeLine" ADD CONSTRAINT "RecipeLine_recipeId_fkey" FOREIGN KEY ("recipeId") REFERENCES "Recipe"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "RecipeLine" ADD CONSTRAINT "RecipeLine_ingredientId_fkey" FOREIGN KEY ("ingredientId") REFERENCES "FoodIngredient"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "RecipeLine" ADD CONSTRAINT "RecipeLine_subRecipeId_fkey" FOREIGN KEY ("subRecipeId") REFERENCES "Recipe"("id") ON DELETE RESTRICT ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "RemarisArticle" ADD CONSTRAINT "RemarisArticle_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "RemarisArticleMap" ADD CONSTRAINT "RemarisArticleMap_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "RemarisArticleMap" ADD CONSTRAINT "RemarisArticleMap_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "RemarisArticle"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "RemarisArticleMap" ADD CONSTRAINT "RemarisArticleMap_recipeId_fkey" FOREIGN KEY ("recipeId") REFERENCES "Recipe"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "RemarisArticleMap" ADD CONSTRAINT "RemarisArticleMap_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "WoltBrand"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "RemarisItemSale" ADD CONSTRAINT "RemarisItemSale_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "RemarisItemSale" ADD CONSTRAINT "RemarisItemSale_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "RemarisItemSale" ADD CONSTRAINT "RemarisItemSale_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "RemarisArticle"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "PurchaseLine" ADD CONSTRAINT "PurchaseLine_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "FoodCostSettings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "FoodIngredient" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Recipe" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "RecipeLine" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "RemarisArticle" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "RemarisArticleMap" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "RemarisItemSale" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PurchaseLine" ENABLE ROW LEVEL SECURITY;

INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "logs", "rolled_back_at", "started_at", "applied_steps_count")
SELECT gen_random_uuid()::text, '632e8442622a2e6a808865435d10f1d69d871f8b8f9b94df99999125e6437242', NOW(), '20261229180000_phase1_food_cost', NULL, NULL, NOW(), 1
WHERE NOT EXISTS (SELECT 1 FROM "_prisma_migrations" WHERE "migration_name" = '20261229180000_phase1_food_cost');
