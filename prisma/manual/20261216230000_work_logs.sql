-- Idempotent work-log SQL for the Supabase SQL Editor.
-- Equivalent to prisma/migrations/20261216230000_work_logs/migration.sql.
-- Safe after `prisma migrate deploy`: schema statements no-op and the history insert is skipped.
-- Safe instead of migrate deploy: the insert records the same checksum Prisma expects,
-- so a later `npx prisma migrate deploy` will not apply this migration twice.
-- Alternative to the INSERT below, after the schema statements succeed:
--   npx prisma migrate resolve --applied 20261216230000_work_logs

-- Attendance records for /hours and the daily Excel sync.
-- Safe to run more than once. Does not FORCE RLS and does not add policies.
-- The database owner used by Prisma bypasses RLS. anon and authenticated stay locked out.

DO $$
BEGIN
  CREATE TYPE "WorkLogStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'APPROVED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "WorkLog" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "locationId" TEXT,
    "workDate" DATE NOT NULL,
    "startTime" TEXT,
    "endTime" TEXT,
    "breakMinutes" INTEGER NOT NULL DEFAULT 0,
    "hours" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "note" TEXT,
    "shiftCode" TEXT,
    "status" "WorkLogStatus" NOT NULL DEFAULT 'DRAFT',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkLog_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "WorkLog" ADD COLUMN IF NOT EXISTS "locationId" TEXT;
ALTER TABLE "WorkLog" ADD COLUMN IF NOT EXISTS "startTime" TEXT;
ALTER TABLE "WorkLog" ADD COLUMN IF NOT EXISTS "endTime" TEXT;
ALTER TABLE "WorkLog" ADD COLUMN IF NOT EXISTS "breakMinutes" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "WorkLog" ADD COLUMN IF NOT EXISTS "hours" DECIMAL(5,2) NOT NULL DEFAULT 0;
ALTER TABLE "WorkLog" ADD COLUMN IF NOT EXISTS "note" TEXT;
ALTER TABLE "WorkLog" ADD COLUMN IF NOT EXISTS "shiftCode" TEXT;
ALTER TABLE "WorkLog" ADD COLUMN IF NOT EXISTS "status" "WorkLogStatus" NOT NULL DEFAULT 'DRAFT';

CREATE UNIQUE INDEX IF NOT EXISTS "WorkLog_companyId_userId_workDate_key" ON "WorkLog"("companyId", "userId", "workDate");
CREATE INDEX IF NOT EXISTS "WorkLog_companyId_workDate_idx" ON "WorkLog"("companyId", "workDate");
CREATE INDEX IF NOT EXISTS "WorkLog_userId_workDate_idx" ON "WorkLog"("userId", "workDate");

DO $$
BEGIN
  ALTER TABLE "WorkLog" ADD CONSTRAINT "WorkLog_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE "WorkLog" ADD CONSTRAINT "WorkLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE "WorkLog" ADD CONSTRAINT "WorkLog_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "WorkLog" ENABLE ROW LEVEL SECURITY;

INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "logs", "rolled_back_at", "started_at", "applied_steps_count")
SELECT
  gen_random_uuid()::text,
  'd50271e0fe2e7483eff3b0632291b683e0ef60dbb7f0088309fa40c3e7828164',
  NOW(),
  '20261216230000_work_logs',
  NULL,
  NULL,
  NOW(),
  1
WHERE NOT EXISTS (
  SELECT 1 FROM "_prisma_migrations" WHERE "migration_name" = '20261216230000_work_logs'
);
