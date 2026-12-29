-- Kiosk clock: devices, QR nonces, encrypted clock events, overview grants.
-- Additive. Safe before deploy. Enables RLS without policies or FORCE.
-- Apply after prisma/manual/20261229210000_phase3_ops.sql.
-- Alternative: npx prisma migrate resolve --applied 20261229220000_kiosk_clock
-- Does not insert devices, grants or clock events.
-- Owner must also set CLOCK_ENCRYPTION_KEY in Vercel. Never commit the key.

-- Kiosk clock: device tokens, rotating QR nonces, encrypted clock events, overview grants.
-- Does not insert devices, grants or clock events.

DO $$ BEGIN ALTER TYPE "AttemptKind" ADD VALUE IF NOT EXISTS 'CLOCK_PIN'; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE "ClockEventKind" AS ENUM ('IN', 'OUT'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "ClockKioskDevice" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "locationId" TEXT NOT NULL,
    "name" TEXT NOT NULL DEFAULT 'Kiosk',
    "tokenHash" TEXT NOT NULL,
    "activatedById" TEXT,
    "activatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ClockKioskDevice_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ClockQrNonce" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "locationId" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "nonceHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ClockQrNonce_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ClockEvent" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "locationId" TEXT NOT NULL,
    "userHmac" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "kind" "ClockEventKind" NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "supersedesId" TEXT,
    "isCurrent" BOOLEAN NOT NULL DEFAULT true,
    "timeEntryId" TEXT,
    "payloadCipher" TEXT NOT NULL,
    "payloadIv" TEXT NOT NULL,
    "payloadTag" TEXT NOT NULL,
    "reason" TEXT,
    "createdByHmac" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ClockEvent_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ClockOverviewGrant" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "grantedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ClockOverviewGrant_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ClockKioskDevice_tokenHash_key" ON "ClockKioskDevice"("tokenHash");
CREATE INDEX IF NOT EXISTS "ClockKioskDevice_companyId_locationId_idx" ON "ClockKioskDevice"("companyId", "locationId");
CREATE UNIQUE INDEX IF NOT EXISTS "ClockQrNonce_nonceHash_key" ON "ClockQrNonce"("nonceHash");
CREATE INDEX IF NOT EXISTS "ClockQrNonce_deviceId_expiresAt_idx" ON "ClockQrNonce"("deviceId", "expiresAt");
CREATE INDEX IF NOT EXISTS "ClockEvent_companyId_day_idx" ON "ClockEvent"("companyId", "day");
CREATE INDEX IF NOT EXISTS "ClockEvent_companyId_userHmac_day_idx" ON "ClockEvent"("companyId", "userHmac", "day");
CREATE INDEX IF NOT EXISTS "ClockEvent_locationId_day_idx" ON "ClockEvent"("locationId", "day");
CREATE INDEX IF NOT EXISTS "ClockEvent_timeEntryId_idx" ON "ClockEvent"("timeEntryId");
CREATE UNIQUE INDEX IF NOT EXISTS "ClockOverviewGrant_companyId_userId_key" ON "ClockOverviewGrant"("companyId", "userId");
CREATE INDEX IF NOT EXISTS "ClockOverviewGrant_userId_idx" ON "ClockOverviewGrant"("userId");

DO $$ BEGIN ALTER TABLE "ClockKioskDevice" ADD CONSTRAINT "ClockKioskDevice_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "ClockKioskDevice" ADD CONSTRAINT "ClockKioskDevice_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "ClockKioskDevice" ADD CONSTRAINT "ClockKioskDevice_activatedById_fkey" FOREIGN KEY ("activatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "ClockQrNonce" ADD CONSTRAINT "ClockQrNonce_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "ClockQrNonce" ADD CONSTRAINT "ClockQrNonce_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "ClockQrNonce" ADD CONSTRAINT "ClockQrNonce_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "ClockKioskDevice"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "ClockEvent" ADD CONSTRAINT "ClockEvent_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "ClockEvent" ADD CONSTRAINT "ClockEvent_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "ClockOverviewGrant" ADD CONSTRAINT "ClockOverviewGrant_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TABLE "ClockOverviewGrant" ADD CONSTRAINT "ClockOverviewGrant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "ClockKioskDevice" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ClockQrNonce" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ClockEvent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ClockOverviewGrant" ENABLE ROW LEVEL SECURITY;

INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "logs", "rolled_back_at", "started_at", "applied_steps_count")
SELECT gen_random_uuid()::text, 'e07ccc52735a8e44db2dfb3b0214707c0f1f7c846d7bf4b874188e7c936e8d5d', NOW(), '20261229220000_kiosk_clock', NULL, NULL, NOW(), 1
WHERE NOT EXISTS (SELECT 1 FROM "_prisma_migrations" WHERE "migration_name" = '20261229220000_kiosk_clock');
