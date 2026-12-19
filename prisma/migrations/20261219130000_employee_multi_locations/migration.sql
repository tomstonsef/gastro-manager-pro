-- Per-employee multi-location assignment. Additive. Keeps Membership.locationId as the primary location.
-- Backfills existing primary locationId rows. Does not insert employees or locations.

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
