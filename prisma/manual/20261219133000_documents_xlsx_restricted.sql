-- Document work-time category and owner/manager visibility. Additive and safe to repeat.
-- Adds EVIDENCIJA_RADA and restrictedToOwnerManager. Does not update existing document rows.
-- Records the Prisma migration if missing.
-- Alternative: npx prisma migrate resolve --applied 20261219133000_documents_xlsx_restricted

ALTER TYPE "DocumentCategory" ADD VALUE IF NOT EXISTS 'EVIDENCIJA_RADA';

ALTER TABLE "Document" ADD COLUMN IF NOT EXISTS "restrictedToOwnerManager" BOOLEAN NOT NULL DEFAULT false;

INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "logs", "rolled_back_at", "started_at", "applied_steps_count")
SELECT gen_random_uuid()::text,
  'eec9bb723aeb7baa5ff86e02a758232f7c3de62acba829fd344e76c71fb9719c',
  NOW(), '20261219133000_documents_xlsx_restricted', NULL, NULL, NOW(), 1
WHERE NOT EXISTS (
  SELECT 1 FROM "_prisma_migrations" WHERE "migration_name" = '20261219133000_documents_xlsx_restricted'
);
