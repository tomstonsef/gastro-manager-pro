-- Generic purchase articles: flag, user lock. Additive and safe before deploy.
-- Does not import purchase lines or rewrite prices.

ALTER TABLE "FoodIngredient" ADD COLUMN IF NOT EXISTS "genericArticle" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "FoodIngredient" ADD COLUMN IF NOT EXISTS "genericLocked" BOOLEAN NOT NULL DEFAULT false;
