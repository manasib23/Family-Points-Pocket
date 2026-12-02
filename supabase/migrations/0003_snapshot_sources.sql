ALTER TABLE public.points_snapshots DROP CONSTRAINT points_snapshots_source_check;
ALTER TABLE public.points_snapshots ADD CONSTRAINT points_snapshots_source_check CHECK (source = ANY (ARRAY['manual','estimate','csv','statement']));
