-- Idempotent Phase 2 SQL for the Supabase SQL Editor.
-- Equivalent to prisma/migrations/20261216210000_phase2_employees/migration.sql.
-- Safe after `prisma migrate deploy`: schema statements no-op and the history insert is skipped.
-- Safe instead of migrate deploy: the insert records the same checksum Prisma expects,
-- so a later `npx prisma migrate deploy` will not apply this migration twice.
-- Alternative to the INSERT below, after the schema statements succeed:
--   npx prisma migrate resolve --applied 20261216210000_phase2_employees

-- Phase 2: employee records, employment history, and company audit log.
-- Safe to run more than once. Does not FORCE RLS and does not add policies.

ALTER TYPE "MembershipStatus" ADD VALUE IF NOT EXISTS 'ARCHIVED';

DO $$
BEGIN
  CREATE TYPE "ContractType" AS ENUM ('INDEFINITE', 'FIXED_TERM', 'STUDENT', 'OCCASIONAL', 'OTHER');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "phone" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "jobTitle" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "contractType" "ContractType";
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "salaryCents" INTEGER;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "startedOn" DATE;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "endedOn" DATE;

CREATE TABLE IF NOT EXISTS "EmploymentEvent" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "actorId" TEXT,
    "summary" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EmploymentEvent_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "AuditLog" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "actorId" TEXT,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "EmploymentEvent_companyId_userId_createdAt_idx" ON "EmploymentEvent"("companyId", "userId", "createdAt");
CREATE INDEX IF NOT EXISTS "AuditLog_companyId_createdAt_idx" ON "AuditLog"("companyId", "createdAt");

DO $$
BEGIN
  ALTER TABLE "EmploymentEvent" ADD CONSTRAINT "EmploymentEvent_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE "EmploymentEvent" ADD CONSTRAINT "EmploymentEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE "EmploymentEvent" ADD CONSTRAINT "EmploymentEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "EmploymentEvent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AuditLog" ENABLE ROW LEVEL SECURITY;

INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "logs", "rolled_back_at", "started_at", "applied_steps_count")
SELECT
  gen_random_uuid()::text,
  '0b807f74857858addc3da7e454ac1b1d28e6294714c479f64800912033a3f1f3',
  NOW(),
  '20261216210000_phase2_employees',
  NULL,
  NULL,
  NOW(),
  1
WHERE NOT EXISTS (
  SELECT 1 FROM "_prisma_migrations" WHERE "migration_name" = '20261216210000_phase2_employees'
);
