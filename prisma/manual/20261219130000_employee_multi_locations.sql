-- Per-employee multi-location assignment. Additive and safe to repeat.
-- Creates MembershipLocation, indexes, foreign keys, and backfills Membership.locationId.
-- Keeps Membership.locationId as the primary location. Does not insert employees or locations.
-- Enables RLS without policies or FORCE.
-- Records the Prisma migration if missing.
-- Alternative: npx prisma migrate resolve --applied 20261219130000_employee_multi_locations

CREATE TABLE IF NOT EXISTS "MembershipLocation" (
    "id" TEXT NOT NULL,
    "membershipId" TEXT NOT NULL,
    "locationId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MembershipLocation_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "MembershipLocation_membershipId_locationId_key" ON "MembershipLocation"("membershipId", "locationId");
CREATE INDEX IF NOT EXISTS "MembershipLocation_membershipId_idx" ON "MembershipLocation"("membershipId");
CREATE INDEX IF NOT EXISTS "MembershipLocation_locationId_idx" ON "MembershipLocation"("locationId");

DO $$
BEGIN
  ALTER TABLE "MembershipLocation" ADD CONSTRAINT "MembershipLocation_membershipId_fkey" FOREIGN KEY ("membershipId") REFERENCES "Membership"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE "MembershipLocation" ADD CONSTRAINT "MembershipLocation_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

INSERT INTO "MembershipLocation" ("id", "membershipId", "locationId", "createdAt")
SELECT gen_random_uuid()::text, m."id", m."locationId", CURRENT_TIMESTAMP
FROM "Membership" m
WHERE m."locationId" IS NOT NULL
ON CONFLICT ("membershipId", "locationId") DO NOTHING;

ALTER TABLE "MembershipLocation" ENABLE ROW LEVEL SECURITY;

INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "logs", "rolled_back_at", "started_at", "applied_steps_count")
SELECT gen_random_uuid()::text,
  '919733ba13a5b04e47e96211412c4b9ca9e9886e52fd3dc693a06107fb869ccf',
  NOW(), '20261219130000_employee_multi_locations', NULL, NULL, NOW(), 1
WHERE NOT EXISTS (
  SELECT 1 FROM "_prisma_migrations" WHERE "migration_name" = '20261219130000_employee_multi_locations'
);
