-- Optional employee OIB for document password protection. Additive and safe to repeat.
-- Adds User.oib. Does not insert or update employee OIB values.
-- Records the Prisma migration if missing.
-- Alternative: npx prisma migrate resolve --applied 20261219160000_user_oib_employee_docs

ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "oib" TEXT;

INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "logs", "rolled_back_at", "started_at", "applied_steps_count")
SELECT gen_random_uuid()::text,
  '6285678981f489537636e283216a40dd26a6c5c1279191d7602c1d3dd42d19a4',
  NOW(), '20261219160000_user_oib_employee_docs', NULL, NULL, NOW(), 1
WHERE NOT EXISTS (
  SELECT 1 FROM "_prisma_migrations" WHERE "migration_name" = '20261219160000_user_oib_employee_docs'
);
