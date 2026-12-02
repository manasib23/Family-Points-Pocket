-- First-time setup: remember who has finished setup, how each person's card gets added,
-- and let members add their OWN card (admins can still add anyone's).

ALTER TABLE public.family_members
  ADD COLUMN IF NOT EXISTS onboarded_at timestamptz,
  ADD COLUMN IF NOT EXISTS card_plan text CHECK (card_plan IN ('admin', 'self', 'none'));

-- Everyone who already uses the app has effectively finished setup.
UPDATE public.family_members SET onboarded_at = now() WHERE user_id IS NOT NULL AND onboarded_at IS NULL;

-- Members add a card only for themselves.
DROP POLICY IF EXISTS "members add own cards" ON public.cards;
CREATE POLICY "members add own cards" ON public.cards FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.family_members m WHERE m.id = member_id AND m.user_id = auth.uid()));

-- Anyone signed in can mark their own setup finished (members can't update their own row directly).
CREATE OR REPLACE FUNCTION public.finish_my_setup()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not signed in'; END IF;
  UPDATE public.family_members SET onboarded_at = coalesce(onboarded_at, now()) WHERE user_id = auth.uid();
END $$;
REVOKE ALL ON FUNCTION public.finish_my_setup() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.finish_my_setup() TO authenticated;
