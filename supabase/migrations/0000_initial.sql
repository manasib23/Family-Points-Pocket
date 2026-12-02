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
