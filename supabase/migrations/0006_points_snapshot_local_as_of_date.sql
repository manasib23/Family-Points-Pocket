ALTER TABLE public.points_snapshots ADD COLUMN as_of_date date;
COMMENT ON COLUMN public.points_snapshots.as_of_date IS 'Browser-local date when available plus pending points were saved; legacy snapshots fall back to recorded_at converted in the browser local time zone.';
