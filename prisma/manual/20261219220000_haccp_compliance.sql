-- HACCP diary, shift checklists and location compliance deadlines.
-- Additive. Safe before deploy. Enables RLS on new tables without policies or FORCE.
-- Records the Prisma migration if missing.
-- Alternative: npx prisma migrate resolve --applied 20261219220000_haccp_compliance

DO $$ BEGIN CREATE TYPE "HaccpEquipmentCategory" AS ENUM ('FRIDGE', 'FREEZER', 'PREP_TABLE', 'HOT_HOLD', 'OTHER'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "HaccpTempSlot" AS ENUM ('MORNING', 'MIDDAY', 'EVENING'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "HaccpDeliveryDecision" AS ENUM ('ACCEPTED', 'REJECTED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "HaccpChecklistKind" AS ENUM ('OPENING', 'CLOSING', 'WEEKLY_CLEANING'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "ComplianceCategory" AS ENUM ('ELECTRICAL', 'GAS', 'FIRE_SAFETY', 'HOOD_VENTILATION', 'DDD', 'OCCUPATIONAL_SAFETY', 'SCALES', 'SANITARY', 'PERMITS_OTHER'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "HaccpEquipment" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "locationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" "HaccpEquipmentCategory" NOT NULL,
    "minTempC" DECIMAL(5,1),
    "maxTempC" DECIMAL(5,1),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "HaccpEquipment_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "HaccpTempLog" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "locationId" TEXT NOT NULL,
    "equipmentId" TEXT NOT NULL,
    "logDate" DATE NOT NULL,
    "slot" "HaccpTempSlot" NOT NULL,
    "temperatureC" DECIMAL(5,1) NOT NULL,
    "outOfRange" BOOLEAN NOT NULL DEFAULT false,
    "correctiveAction" TEXT,
    "recordedById" TEXT,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "HaccpTempLog_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "HaccpDeliveryLog" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "locationId" TEXT NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "supplierName" TEXT NOT NULL,
    "foodCategory" TEXT NOT NULL,
    "receivedTempC" DECIMAL(5,1),
    "packagingOk" BOOLEAN NOT NULL,
    "vehicleHygieneOk" BOOLEAN NOT NULL,
    "expiryChecked" BOOLEAN NOT NULL,
    "decision" "HaccpDeliveryDecision" NOT NULL,
    "correctiveAction" TEXT,
    "recordedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "HaccpDeliveryLog_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "HaccpChecklistTemplate" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "locationId" TEXT NOT NULL,
    "kind" "HaccpChecklistKind" NOT NULL,
    "title" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "HaccpChecklistTemplate_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "HaccpChecklistItem" (
    "id" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "HaccpChecklistItem_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "HaccpChecklistRun" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "locationId" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "kind" "HaccpChecklistKind" NOT NULL,
    "runDate" DATE NOT NULL,
    "notes" TEXT,
    "recordedById" TEXT,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "HaccpChecklistRun_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "HaccpChecklistRunItem" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "itemId" TEXT,
    "label" TEXT NOT NULL,
    "checked" BOOLEAN NOT NULL DEFAULT false,
    "note" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "HaccpChecklistRunItem_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ComplianceRecord" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "locationId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "category" "ComplianceCategory" NOT NULL,
    "providerName" TEXT,
    "providerPhone" TEXT,
    "providerEmail" TEXT,
    "lastInspectionDate" DATE NOT NULL,
    "validityMonths" INTEGER NOT NULL,
    "expiresAt" DATE NOT NULL,
    "remindAt30" BOOLEAN NOT NULL DEFAULT true,
    "remindAt14" BOOLEAN NOT NULL DEFAULT true,
    "remindAt7" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "fileName" TEXT,
    "storagePath" TEXT,
    "mimeType" TEXT,
    "sizeBytes" INTEGER,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ComplianceRecord_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "HaccpEquipment_locationId_name_key" ON "HaccpEquipment"("locationId", "name");
CREATE INDEX IF NOT EXISTS "HaccpEquipment_companyId_locationId_isActive_idx" ON "HaccpEquipment"("companyId", "locationId", "isActive");
CREATE UNIQUE INDEX IF NOT EXISTS "HaccpTempLog_equipmentId_logDate_slot_key" ON "HaccpTempLog"("equipmentId", "logDate", "slot");
CREATE INDEX IF NOT EXISTS "HaccpTempLog_companyId_logDate_idx" ON "HaccpTempLog"("companyId", "logDate");
CREATE INDEX IF NOT EXISTS "HaccpTempLog_locationId_logDate_slot_idx" ON "HaccpTempLog"("locationId", "logDate", "slot");
CREATE INDEX IF NOT EXISTS "HaccpDeliveryLog_companyId_receivedAt_idx" ON "HaccpDeliveryLog"("companyId", "receivedAt");
CREATE INDEX IF NOT EXISTS "HaccpDeliveryLog_locationId_receivedAt_idx" ON "HaccpDeliveryLog"("locationId", "receivedAt");
CREATE UNIQUE INDEX IF NOT EXISTS "HaccpChecklistTemplate_locationId_kind_key" ON "HaccpChecklistTemplate"("locationId", "kind");
CREATE INDEX IF NOT EXISTS "HaccpChecklistTemplate_companyId_locationId_idx" ON "HaccpChecklistTemplate"("companyId", "locationId");
CREATE INDEX IF NOT EXISTS "HaccpChecklistItem_templateId_sortOrder_idx" ON "HaccpChecklistItem"("templateId", "sortOrder");
CREATE UNIQUE INDEX IF NOT EXISTS "HaccpChecklistRun_locationId_kind_runDate_key" ON "HaccpChecklistRun"("locationId", "kind", "runDate");
CREATE INDEX IF NOT EXISTS "HaccpChecklistRun_companyId_runDate_idx" ON "HaccpChecklistRun"("companyId", "runDate");
CREATE INDEX IF NOT EXISTS "HaccpChecklistRun_locationId_runDate_idx" ON "HaccpChecklistRun"("locationId", "runDate");
CREATE INDEX IF NOT EXISTS "HaccpChecklistRunItem_runId_sortOrder_idx" ON "HaccpChecklistRunItem"("runId", "sortOrder");
CREATE INDEX IF NOT EXISTS "ComplianceRecord_companyId_expiresAt_idx" ON "ComplianceRecord"("companyId", "expiresAt");
CREATE INDEX IF NOT EXISTS "ComplianceRecord_locationId_expiresAt_idx" ON "ComplianceRecord"("locationId", "expiresAt");
CREATE INDEX IF NOT EXISTS "ComplianceRecord_companyId_category_idx" ON "ComplianceRecord"("companyId", "category");

DO $$ BEGIN ALTER TABLE "HaccpEquipment" ADD CONSTRAINT "HaccpEquipment_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "HaccpEquipment" ADD CONSTRAINT "HaccpEquipment_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "HaccpTempLog" ADD CONSTRAINT "HaccpTempLog_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "HaccpTempLog" ADD CONSTRAINT "HaccpTempLog_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "HaccpTempLog" ADD CONSTRAINT "HaccpTempLog_equipmentId_fkey" FOREIGN KEY ("equipmentId") REFERENCES "HaccpEquipment"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "HaccpTempLog" ADD CONSTRAINT "HaccpTempLog_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "HaccpDeliveryLog" ADD CONSTRAINT "HaccpDeliveryLog_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "HaccpDeliveryLog" ADD CONSTRAINT "HaccpDeliveryLog_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "HaccpDeliveryLog" ADD CONSTRAINT "HaccpDeliveryLog_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "HaccpChecklistTemplate" ADD CONSTRAINT "HaccpChecklistTemplate_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "HaccpChecklistTemplate" ADD CONSTRAINT "HaccpChecklistTemplate_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "HaccpChecklistItem" ADD CONSTRAINT "HaccpChecklistItem_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "HaccpChecklistTemplate"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "HaccpChecklistRun" ADD CONSTRAINT "HaccpChecklistRun_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "HaccpChecklistRun" ADD CONSTRAINT "HaccpChecklistRun_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "HaccpChecklistRun" ADD CONSTRAINT "HaccpChecklistRun_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "HaccpChecklistTemplate"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "HaccpChecklistRun" ADD CONSTRAINT "HaccpChecklistRun_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "HaccpChecklistRunItem" ADD CONSTRAINT "HaccpChecklistRunItem_runId_fkey" FOREIGN KEY ("runId") REFERENCES "HaccpChecklistRun"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "ComplianceRecord" ADD CONSTRAINT "ComplianceRecord_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "ComplianceRecord" ADD CONSTRAINT "ComplianceRecord_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "ComplianceRecord" ADD CONSTRAINT "ComplianceRecord_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "HaccpEquipment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "HaccpTempLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "HaccpDeliveryLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "HaccpChecklistTemplate" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "HaccpChecklistItem" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "HaccpChecklistRun" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "HaccpChecklistRunItem" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ComplianceRecord" ENABLE ROW LEVEL SECURITY;

INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "logs", "rolled_back_at", "started_at", "applied_steps_count")
SELECT gen_random_uuid()::text, '193016af0a26cd2d94eb200165930245af5b4b588e71de39760d7e4cdd005500', NOW(), '20261219220000_haccp_compliance', NULL, NULL, NOW(), 1
WHERE NOT EXISTS (SELECT 1 FROM "_prisma_migrations" WHERE "migration_name" = '20261219220000_haccp_compliance');
