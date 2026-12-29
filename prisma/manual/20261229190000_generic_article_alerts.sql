-- Generic purchase articles: flag, user lock. Additive and safe before deploy.
-- Records the Prisma migration if missing.
-- Alternative: npx prisma migrate resolve --applied 20261229190000_generic_article_alerts
-- Does not import purchase lines or rewrite prices.
-- Owner applies this file in the Supabase SQL editor.

ALTER TABLE "FoodIngredient" ADD COLUMN IF NOT EXISTS "genericArticle" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "FoodIngredient" ADD COLUMN IF NOT EXISTS "genericLocked" BOOLEAN NOT NULL DEFAULT false;

INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "logs", "rolled_back_at", "started_at", "applied_steps_count")
SELECT gen_random_uuid()::text, '271c850a3137f81b27de457503273113fd4da26be0f0244830ae75a65136dfde', NOW(), '20261229190000_generic_article_alerts', NULL, NULL, NOW(), 1
WHERE NOT EXISTS (SELECT 1 FROM "_prisma_migrations" WHERE "migration_name" = '20261229190000_generic_article_alerts');
