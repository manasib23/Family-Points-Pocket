-- Family Points Pocket: full database setup.
-- Paste this whole file into Supabase → SQL Editor → New query, then click Run. Run it ONCE on a fresh project.

-- ===== migrations/0000_initial.sql =====
create table public.families (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);
create table public.family_members (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  name text not null,
  role text not null default 'member' check (role in ('admin','member')),
  email text,
  user_id uuid unique,
  created_at timestamptz not null default now()
);
create table public.cards (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.family_members(id) on delete cascade,
  product text not null default 'chase_sapphire_reserve',
  card_open_date date not null,
  annual_fee numeric not null default 795,
  created_at timestamptz not null default now()
);
create table public.points_snapshots (
  id uuid primary key default gen_random_uuid(),
  card_id uuid not null references public.cards(id) on delete cascade,
  balance integer not null,
  is_estimate boolean not null default false,
  recorded_at timestamptz not null default now(),
  source text not null default 'manual' check (source in ('manual','estimate'))
);
create table public.credit_usage (
  id uuid primary key default gen_random_uuid(),
  card_id uuid not null references public.cards(id) on delete cascade,
  credit_key text not null,
  period_start date not null,
  amount_used numeric not null default 0,
  marked_by uuid,
  updated_at timestamptz not null default now(),
  unique (card_id, credit_key, period_start)
);
create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  card_id uuid not null references public.cards(id) on delete cascade,
  date date not null,
  merchant_raw text not null,
  amount numeric not null,
  category text,
  multiplier numeric,
  categorized_by text check (categorized_by in ('rule','ai','manual')),
  confirmed boolean not null default false
);

grant select, insert, update, delete on public.families, public.family_members, public.cards, public.points_snapshots, public.credit_usage, public.transactions to authenticated;
grant all on public.families, public.family_members, public.cards, public.points_snapshots, public.credit_usage, public.transactions to service_role;

alter table public.families enable row level security;
alter table public.family_members enable row level security;
alter table public.cards enable row level security;
alter table public.points_snapshots enable row level security;
alter table public.credit_usage enable row level security;
alter table public.transactions enable row level security;

create or replace function public.my_family_id() returns uuid language sql stable security definer set search_path = public as $$
  select family_id from public.family_members where user_id = auth.uid() limit 1
$$;
create or replace function public.is_family_admin() returns boolean language sql stable security definer set search_path = public as $$
  select exists(select 1 from public.family_members where user_id = auth.uid() and role = 'admin')
$$;
create or replace function public.card_family_id(_card uuid) returns uuid language sql stable security definer set search_path = public as $$
  select m.family_id from public.cards c join public.family_members m on m.id = c.member_id where c.id = _card
$$;
create or replace function public.member_family_id(_member uuid) returns uuid language sql stable security definer set search_path = public as $$
  select family_id from public.family_members where id = _member
$$;

create policy "view own family" on public.families for select to authenticated using (id = public.my_family_id());
create policy "admin rename family" on public.families for update to authenticated using (id = public.my_family_id() and public.is_family_admin());

create policy "view members" on public.family_members for select to authenticated using (family_id = public.my_family_id());
create policy "admin add members" on public.family_members for insert to authenticated with check (family_id = public.my_family_id() and public.is_family_admin());
create policy "admin edit members" on public.family_members for update to authenticated using (family_id = public.my_family_id() and public.is_family_admin()) with check (family_id = public.my_family_id());
create policy "admin remove members" on public.family_members for delete to authenticated using (family_id = public.my_family_id() and public.is_family_admin() and user_id is distinct from auth.uid());

create policy "view cards" on public.cards for select to authenticated using (public.member_family_id(member_id) = public.my_family_id());
create policy "admin add cards" on public.cards for insert to authenticated with check (public.member_family_id(member_id) = public.my_family_id() and public.is_family_admin());
create policy "admin edit cards" on public.cards for update to authenticated using (public.member_family_id(member_id) = public.my_family_id() and public.is_family_admin());
create policy "admin remove cards" on public.cards for delete to authenticated using (public.member_family_id(member_id) = public.my_family_id() and public.is_family_admin());

create policy "view points" on public.points_snapshots for select to authenticated using (public.card_family_id(card_id) = public.my_family_id());
create policy "family add points" on public.points_snapshots for insert to authenticated with check (public.card_family_id(card_id) = public.my_family_id());

create policy "view usage" on public.credit_usage for select to authenticated using (public.card_family_id(card_id) = public.my_family_id());
create policy "family add usage" on public.credit_usage for insert to authenticated with check (public.card_family_id(card_id) = public.my_family_id() and marked_by = auth.uid());
create policy "family edit usage" on public.credit_usage for update to authenticated using (public.card_family_id(card_id) = public.my_family_id()) with check (marked_by = auth.uid());

create policy "view tx" on public.transactions for select to authenticated using (public.card_family_id(card_id) = public.my_family_id());
create policy "admin write tx" on public.transactions for all to authenticated using (public.card_family_id(card_id) = public.my_family_id() and public.is_family_admin()) with check (public.card_family_id(card_id) = public.my_family_id() and public.is_family_admin());

-- (Lovable's demo "Me / Mom / Dad" seed data removed for a clean start.)

-- Link new sign-ups to a family: matching member email first, else a brand-new family with them as admin.
create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
declare fam uuid;
begin
  update public.family_members set user_id = new.id
   where id = (select id from public.family_members where lower(email) = lower(new.email) and user_id is null limit 1);
  if found then return new; end if;
  insert into public.families (name) values ('My Family') returning id into fam;
  insert into public.family_members (family_id, name, role, email, user_id)
   values (fam, coalesce(split_part(new.email,'@',1),'Me'), 'admin', new.email, new.id);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();


-- ===== migrations/0001_family_invites.sql =====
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


-- ===== migrations/0002_transactions_memory_statements.sql =====
ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS post_date date,
  ADD COLUMN IF NOT EXISTS tx_type text,
  ADD COLUMN IF NOT EXISTS bucket text,
  ADD COLUMN IF NOT EXISTS confidence text,
  ADD COLUMN IF NOT EXISTS reason text,
  ADD COLUMN IF NOT EXISTS needs_review boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS dedupe_key text,
  ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
CREATE UNIQUE INDEX IF NOT EXISTS transactions_card_dedupe ON public.transactions(card_id, dedupe_key);

DROP POLICY IF EXISTS "admin write tx" ON public.transactions;
CREATE POLICY "family add tx" ON public.transactions FOR INSERT TO authenticated WITH CHECK (card_family_id(card_id) = my_family_id());
CREATE POLICY "family edit tx" ON public.transactions FOR UPDATE TO authenticated USING (card_family_id(card_id) = my_family_id()) WITH CHECK (card_family_id(card_id) = my_family_id());
CREATE POLICY "admin delete tx" ON public.transactions FOR DELETE TO authenticated USING (card_family_id(card_id) = my_family_id() AND is_family_admin());

CREATE TABLE public.merchant_memory (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id uuid NOT NULL REFERENCES public.families(id) ON DELETE CASCADE,
  merchant_key text NOT NULL,
  bucket text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (family_id, merchant_key)
);
GRANT SELECT, INSERT, UPDATE ON public.merchant_memory TO authenticated;
GRANT ALL ON public.merchant_memory TO service_role;
ALTER TABLE public.merchant_memory ENABLE ROW LEVEL SECURITY;
CREATE POLICY "view memory" ON public.merchant_memory FOR SELECT TO authenticated USING (family_id = my_family_id());
CREATE POLICY "add memory" ON public.merchant_memory FOR INSERT TO authenticated WITH CHECK (family_id = my_family_id());
CREATE POLICY "edit memory" ON public.merchant_memory FOR UPDATE TO authenticated USING (family_id = my_family_id()) WITH CHECK (family_id = my_family_id());

CREATE TABLE public.statements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  card_id uuid NOT NULL REFERENCES public.cards(id) ON DELETE CASCADE,
  period_start date NOT NULL,
  period_end date NOT NULL,
  chase_buckets jsonb NOT NULL DEFAULT '{}'::jsonb,
  estimated_buckets jsonb NOT NULL DEFAULT '{}'::jsonb,
  chase_total integer NOT NULL,
  estimated_total integer NOT NULL DEFAULT 0,
  new_balance integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (card_id, period_end)
);
GRANT SELECT, INSERT, UPDATE ON public.statements TO authenticated;
GRANT ALL ON public.statements TO service_role;
ALTER TABLE public.statements ENABLE ROW LEVEL SECURITY;
CREATE POLICY "view statements" ON public.statements FOR SELECT TO authenticated USING (card_family_id(card_id) = my_family_id());
CREATE POLICY "add statements" ON public.statements FOR INSERT TO authenticated WITH CHECK (card_family_id(card_id) = my_family_id());
CREATE POLICY "edit statements" ON public.statements FOR UPDATE TO authenticated USING (card_family_id(card_id) = my_family_id()) WITH CHECK (card_family_id(card_id) = my_family_id());

CREATE TABLE public.hidden_perks (
  card_id uuid NOT NULL REFERENCES public.cards(id) ON DELETE CASCADE,
  credit_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (card_id, credit_key)
);
GRANT SELECT, INSERT, DELETE ON public.hidden_perks TO authenticated;
GRANT ALL ON public.hidden_perks TO service_role;
ALTER TABLE public.hidden_perks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "view hidden" ON public.hidden_perks FOR SELECT TO authenticated USING (card_family_id(card_id) = my_family_id());
CREATE POLICY "add hidden" ON public.hidden_perks FOR INSERT TO authenticated WITH CHECK (card_family_id(card_id) = my_family_id());
CREATE POLICY "remove hidden" ON public.hidden_perks FOR DELETE TO authenticated USING (card_family_id(card_id) = my_family_id());


-- ===== migrations/0003_snapshot_sources.sql =====
ALTER TABLE public.points_snapshots DROP CONSTRAINT points_snapshots_source_check;
ALTER TABLE public.points_snapshots ADD CONSTRAINT points_snapshots_source_check CHECK (source = ANY (ARRAY['manual','estimate','csv','statement']));


-- ===== migrations/0004_set_my_name.sql =====
CREATE OR REPLACE FUNCTION public.set_my_name(_name text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not signed in'; END IF;
  IF length(trim(coalesce(_name,''))) = 0 OR length(trim(_name)) > 40 THEN RAISE EXCEPTION 'Name must be 1-40 characters'; END IF;
  UPDATE public.family_members SET name = trim(_name) WHERE user_id = auth.uid();
END $$;
REVOKE ALL ON FUNCTION public.set_my_name(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_my_name(text) TO authenticated;


-- ===== migrations/0005_allow_transaction_learning_sources.sql =====
ALTER TABLE public.transactions DROP CONSTRAINT transactions_categorized_by_check;
ALTER TABLE public.transactions ADD CONSTRAINT transactions_categorized_by_check CHECK (categorized_by IN ('rule', 'ai', 'manual', 'known', 'memory', 'recon', 'user'));


-- ===== migrations/0006_points_snapshot_local_as_of_date.sql =====
ALTER TABLE public.points_snapshots ADD COLUMN as_of_date date;
COMMENT ON COLUMN public.points_snapshots.as_of_date IS 'Browser-local date when available plus pending points were saved; legacy snapshots fall back to recorded_at converted in the browser local time zone.';


-- ===== migrations/0007_points_available_pending.sql =====
ALTER TABLE public.points_snapshots ADD COLUMN IF NOT EXISTS available integer, ADD COLUMN IF NOT EXISTS pending integer;


-- ===== migrations/0008_split_credit_usage_auto_manual.sql =====
ALTER TABLE public.credit_usage ADD COLUMN auto_amount numeric NOT NULL DEFAULT 0;
ALTER TABLE public.credit_usage ADD COLUMN manual_amount numeric;
UPDATE public.credit_usage SET manual_amount = amount_used WHERE amount_used <> 0;
COMMENT ON COLUMN public.credit_usage.amount_used IS 'DEPRECATED: mirror of coalesce(manual_amount, auto_amount); read manual_amount/auto_amount instead';


-- ===== migrations/0009_credit_label_memory.sql =====
CREATE TABLE public.credit_label_memory (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id uuid NOT NULL REFERENCES public.families(id) ON DELETE CASCADE,
  label_key text NOT NULL,
  credit_key text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (family_id, label_key)
);
GRANT SELECT, INSERT, UPDATE ON public.credit_label_memory TO authenticated;
GRANT ALL ON public.credit_label_memory TO service_role;
ALTER TABLE public.credit_label_memory ENABLE ROW LEVEL SECURITY;
CREATE POLICY "view label memory" ON public.credit_label_memory FOR SELECT TO authenticated USING (family_id = public.my_family_id());
CREATE POLICY "add label memory" ON public.credit_label_memory FOR INSERT TO authenticated WITH CHECK (family_id = public.my_family_id());
CREATE POLICY "edit label memory" ON public.credit_label_memory FOR UPDATE TO authenticated USING (family_id = public.my_family_id()) WITH CHECK (family_id = public.my_family_id());


-- ===== migrations/0010_spend_unlocks.sql =====
CREATE TABLE public.spend_unlocks (
  card_id uuid NOT NULL REFERENCES public.cards(id) ON DELETE CASCADE,
  year integer NOT NULL CHECK (year BETWEEN 2000 AND 9999),
  unlocked_on date,
  source text NOT NULL CHECK (source IN ('calculated', 'user')),
  PRIMARY KEY (card_id, year)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.spend_unlocks TO authenticated;
GRANT ALL ON public.spend_unlocks TO service_role;
ALTER TABLE public.spend_unlocks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "family view unlocks" ON public.spend_unlocks FOR SELECT TO authenticated USING (public.card_family_id(card_id) = (select public.my_family_id()));
CREATE POLICY "family add unlocks" ON public.spend_unlocks FOR INSERT TO authenticated WITH CHECK (public.card_family_id(card_id) = (select public.my_family_id()));
CREATE POLICY "family edit unlocks" ON public.spend_unlocks FOR UPDATE TO authenticated USING (public.card_family_id(card_id) = (select public.my_family_id())) WITH CHECK (public.card_family_id(card_id) = (select public.my_family_id()));
CREATE POLICY "family remove unlocks" ON public.spend_unlocks FOR DELETE TO authenticated USING (public.card_family_id(card_id) = (select public.my_family_id()));



-- ===== migrations/0011_first_time_setup.sql =====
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


-- ===== migrations/0012_family_wide_editing.sql =====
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
