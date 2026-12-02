CREATE TABLE public.family_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id uuid NOT NULL REFERENCES public.families(id) ON DELETE CASCADE,
  member_id uuid NOT NULL REFERENCES public.family_members(id) ON DELETE CASCADE,
  code text NOT NULL UNIQUE DEFAULT upper(substr(replace(gen_random_uuid()::text,'-',''),1,8)),
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '7 days',
  accepted_at timestamptz,
  accepted_by uuid,
  revoked_at timestamptz
);
GRANT SELECT, INSERT, UPDATE ON public.family_invites TO authenticated;
GRANT ALL ON public.family_invites TO service_role;
ALTER TABLE public.family_invites ENABLE ROW LEVEL SECURITY;

CREATE POLICY "admin view invites" ON public.family_invites FOR SELECT TO authenticated
  USING (family_id = public.my_family_id() AND public.is_family_admin());
CREATE POLICY "admin create invites" ON public.family_invites FOR INSERT TO authenticated
  WITH CHECK (family_id = public.my_family_id() AND public.is_family_admin()
    AND public.member_family_id(member_id) = family_id AND created_by = auth.uid()
    AND accepted_at IS NULL AND revoked_at IS NULL);
CREATE POLICY "admin revoke invites" ON public.family_invites FOR UPDATE TO authenticated
  USING (family_id = public.my_family_id() AND public.is_family_admin())
  WITH CHECK (family_id = public.my_family_id() AND public.is_family_admin());

-- Tighten existing write checks so rows can't be moved into another family
DROP POLICY "admin edit cards" ON public.cards;
CREATE POLICY "admin edit cards" ON public.cards FOR UPDATE TO authenticated
  USING (public.member_family_id(member_id) = public.my_family_id() AND public.is_family_admin())
  WITH CHECK (public.member_family_id(member_id) = public.my_family_id() AND public.is_family_admin());
DROP POLICY "family edit usage" ON public.credit_usage;
CREATE POLICY "family edit usage" ON public.credit_usage FOR UPDATE TO authenticated
  USING (public.card_family_id(card_id) = public.my_family_id())
  WITH CHECK (public.card_family_id(card_id) = public.my_family_id() AND marked_by = auth.uid());

-- Public preview of an invite (only safe fields)
CREATE OR REPLACE FUNCTION public.invite_preview(_code text)
RETURNS TABLE(family_name text, member_name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT f.name, m.name FROM public.family_invites i
  JOIN public.families f ON f.id = i.family_id
  JOIN public.family_members m ON m.id = i.member_id
  WHERE i.code = upper(trim(_code)) AND i.accepted_at IS NULL AND i.revoked_at IS NULL
    AND i.expires_at > now() AND m.user_id IS NULL
$$;
GRANT EXECUTE ON FUNCTION public.invite_preview(text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.accept_invite(_code text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  inv public.family_invites%ROWTYPE;
  uid uuid := auth.uid();
  cur public.family_members%ROWTYPE;
  others int;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Please sign in first'; END IF;
  SELECT * INTO inv FROM public.family_invites WHERE code = upper(trim(_code)) FOR UPDATE;
  IF NOT FOUND OR inv.revoked_at IS NOT NULL THEN RAISE EXCEPTION 'This invite is not valid'; END IF;
  IF inv.accepted_at IS NOT NULL THEN RAISE EXCEPTION 'This invite was already used'; END IF;
  IF inv.expires_at <= now() THEN RAISE EXCEPTION 'This invite has expired'; END IF;
  IF EXISTS (SELECT 1 FROM public.family_members WHERE id = inv.member_id AND user_id IS NOT NULL) THEN
    RAISE EXCEPTION 'That person already has an account';
  END IF;

  SELECT * INTO cur FROM public.family_members WHERE user_id = uid LIMIT 1;
  IF FOUND THEN
    IF cur.family_id = inv.family_id THEN RAISE EXCEPTION 'You are already in this family'; END IF;
    SELECT count(*) INTO others FROM public.family_members WHERE family_id = cur.family_id AND id <> cur.id;
    IF others > 0 THEN RAISE EXCEPTION 'You already belong to another family with other people'; END IF;
    -- Remove the empty family that was auto-created for this user
    DELETE FROM public.credit_usage WHERE card_id IN (SELECT id FROM public.cards WHERE member_id = cur.id);
    DELETE FROM public.points_snapshots WHERE card_id IN (SELECT id FROM public.cards WHERE member_id = cur.id);
    DELETE FROM public.transactions WHERE card_id IN (SELECT id FROM public.cards WHERE member_id = cur.id);
    DELETE FROM public.cards WHERE member_id = cur.id;
    DELETE FROM public.family_invites WHERE family_id = cur.family_id;
    DELETE FROM public.family_members WHERE id = cur.id;
    DELETE FROM public.families WHERE id = cur.family_id;
  END IF;

  UPDATE public.family_members SET user_id = uid WHERE id = inv.member_id;
  UPDATE public.family_invites SET accepted_at = now(), accepted_by = uid WHERE id = inv.id;
  RETURN inv.family_id;
END $$;
REVOKE EXECUTE ON FUNCTION public.accept_invite(text) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.accept_invite(text) TO authenticated;
