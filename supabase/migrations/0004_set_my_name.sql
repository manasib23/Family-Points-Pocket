CREATE OR REPLACE FUNCTION public.set_my_name(_name text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not signed in'; END IF;
  IF length(trim(coalesce(_name,''))) = 0 OR length(trim(_name)) > 40 THEN RAISE EXCEPTION 'Name must be 1-40 characters'; END IF;
  UPDATE public.family_members SET name = trim(_name) WHERE user_id = auth.uid();
END $$;
REVOKE ALL ON FUNCTION public.set_my_name(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_my_name(text) TO authenticated;
