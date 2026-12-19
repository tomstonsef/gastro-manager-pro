-- Document work-time category and owner/manager visibility. Additive and safe to repeat.
-- Does not update existing document rows.

ALTER TYPE "DocumentCategory" ADD VALUE IF NOT EXISTS 'EVIDENCIJA_RADA';

ALTER TABLE "Document" ADD COLUMN IF NOT EXISTS "restrictedToOwnerManager" BOOLEAN NOT NULL DEFAULT false;
