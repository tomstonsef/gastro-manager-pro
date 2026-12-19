-- Optional employee OIB for document password protection. Additive and safe to repeat.
-- Does not insert or update employee OIB values.

ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "oib" TEXT;
