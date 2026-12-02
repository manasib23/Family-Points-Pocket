ALTER TABLE public.points_snapshots ADD COLUMN IF NOT EXISTS available integer, ADD COLUMN IF NOT EXISTS pending integer;
