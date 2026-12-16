-- Optional per-location logo key and accent. Additive and safe to repeat.
ALTER TABLE "Location" ADD COLUMN IF NOT EXISTS "logoKey" TEXT;
ALTER TABLE "Location" ADD COLUMN IF NOT EXISTS "accentColor" TEXT;
