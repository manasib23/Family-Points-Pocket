-- Everyone in a family can add people, invite them, rename them and add anyone's cards.
-- Only the admin can remove people or delete cards (unchanged).

-- Add people
DROP POLICY IF EXISTS "admin add members" ON public.family_members;
DROP POLICY IF EXISTS "family add members" ON public.family_members;
CREATE POLICY "family add members" ON public.family_members FOR INSERT TO authenticated
  WITH CHECK (family_id = public.my_family_id() AND role = 'member' AND user_id IS NULL);

-- Add cards for anyone in the family
DROP POLICY IF EXISTS "admin add cards" ON public.cards;
DROP POLICY IF EXISTS "members add own cards" ON public.cards;
DROP POLICY IF EXISTS "family add cards" ON public.cards;
CREATE POLICY "family add cards" ON public.cards FOR INSERT TO authenticated
  WITH CHECK (public.member_family_id(member_id) = public.my_family_id());

-- Invites: anyone in the family can view, create and cancel them
DROP POLICY IF EXISTS "admin view invites" ON public.family_invites;
DROP POLICY IF EXISTS "admin create invites" ON public.family_invites;
DROP POLICY IF EXISTS "admin revoke invites" ON public.family_invites;
DROP POLICY IF EXISTS "family view invites" ON public.family_invites;
DROP POLICY IF EXISTS "family create invites" ON public.family_invites;
DROP POLICY IF EXISTS "family revoke invites" ON public.family_invites;
CREATE POLICY "family view invites" ON public.family_invites FOR SELECT TO authenticated
  USING (family_id = public.my_family_id());
CREATE POLICY "family create invites" ON public.family_invites FOR INSERT TO authenticated
  WITH CHECK (family_id = public.my_family_id() AND public.member_family_id(member_id) = family_id
    AND created_by = auth.uid() AND accepted_at IS NULL AND revoked_at IS NULL);
CREATE POLICY "family revoke invites" ON public.family_invites FOR UPDATE TO authenticated
  USING (family_id = public.my_family_id()) WITH CHECK (family_id = public.my_family_id());

-- Rename someone or record how their card gets added, without letting anyone change roles or logins.
CREATE OR REPLACE FUNCTION public.update_member(_member uuid, _name text, _card_plan text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not signed in'; END IF;
  IF public.member_family_id(_member) IS DISTINCT FROM public.my_family_id() THEN RAISE EXCEPTION 'Not in your family'; END IF;
  IF _name IS NOT NULL AND (length(trim(_name)) = 0 OR length(trim(_name)) > 40) THEN RAISE EXCEPTION 'Name must be 1-40 characters'; END IF;
  IF _card_plan IS NOT NULL AND _card_plan NOT IN ('admin', 'self', 'none') THEN RAISE EXCEPTION 'Unknown card plan'; END IF;
  UPDATE public.family_members
     SET name = coalesce(trim(_name), name), card_plan = coalesce(_card_plan, card_plan)
   WHERE id = _member;
END $$;
REVOKE ALL ON FUNCTION public.update_member(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_member(uuid, text, text) TO authenticated;
