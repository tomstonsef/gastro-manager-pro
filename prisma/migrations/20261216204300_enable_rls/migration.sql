-- Enable row level security on every table in public, including _prisma_migrations.
-- Idempotent: ENABLE ROW LEVEL SECURITY is a no-op when RLS is already on.
-- No FORCE and no policies. The postgres table owner used by Prisma bypasses RLS.
-- anon and authenticated (PostgREST) have no policies, so they cannot read or write.
DO $$
DECLARE
  tbl text;
BEGIN
  FOR tbl IN
    SELECT tablename
    FROM pg_tables
    WHERE schemaname = 'public'
  LOOP
    EXECUTE format('ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY', 'public', tbl);
  END LOOP;
END $$;
