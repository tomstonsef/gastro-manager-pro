-- Optional location logo key and accent colour.
-- Additive: two nullable columns on Location. No new tables, so no extra RLS.
-- Safe before deploy. The history insert is skipped if Prisma already applied this migration.
-- Alternative: npx prisma migrate resolve --applied 20261216224500_location_branding

-- Optional per-location logo key and accent. Additive and safe to repeat.
ALTER TABLE "Location" ADD COLUMN IF NOT EXISTS "logoKey" TEXT;
ALTER TABLE "Location" ADD COLUMN IF NOT EXISTS "accentColor" TEXT;

INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "logs", "rolled_back_at", "started_at", "applied_steps_count")
SELECT gen_random_uuid()::text,
  'a685fcda957dc0289df057d06aad041d66e02331ba8f45e6ddc519b65aa24ae1',
  NOW(), '20261216224500_location_branding', NULL, NULL, NOW(), 1
WHERE NOT EXISTS (
  SELECT 1 FROM "_prisma_migrations" WHERE "migration_name" = '20261216224500_location_branding'
);
