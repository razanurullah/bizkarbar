-- =====================================================================
-- BizKarbar (bizkarbar.razanurullah.com) — Supabase schema
-- Run once in Supabase Dashboard > SQL Editor (same project as POS;
-- bk_* tables only, pos_*/Money data untouched). Safe to re-run.
-- No passwords here. Users sign up inside the app (mobile/username/
-- email + password, synthetic email @users.bizkarbar.local) and land
-- as role='pending'. Super Admin (01737845239) is auto-promoted by
-- trigger; owner/operator approval happens inside the app.
-- Roles: super_admin (all shops), owner (own shop, profit, delete,
-- user approval), operator (entry+edit, NO delete, NO profit/costs,
-- NO user settings), pending (no data). RLS enforces this in DB.
-- =====================================================================
create extension if not exists pgcrypto;

create table if not exists public.bk_shops (
  id text primary key, name text not null, name_en text, type text,
  phone text, address text, modules jsonb not null default '{}',
  active boolean not null default true,
  created_at timestamptz not null default now());
create table if not exists public.bk_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null, ident text unique not null,
  role text not null default 'pending'
    check (role in ('super_admin','owner','operator','pending')),
  shop_id text references public.bk_shops(id),
  active boolean not null default true,
  created_at timestamptz not null default now());

-- Generic entity tables: id + shop_id + jsonb payload columns are
-- flattened by the app; keep explicit columns via jsonb 'data' merge
-- is avoided — app sends flat fields, so tables use jsonb catch-all:
do $$
declare t text;
begin
  foreach t in array array['products','parties','purchases','sales',
                           'orders','expenses','costs'] loop
    execute format(
      'create table if not exists public.bk_%I (
         id text primary key,
         shop_id text not null references public.bk_shops(id),
         data jsonb not null default ''{}'',
         updated_at timestamptz not null default now())', t);
    execute format(
      'create index if not exists bk_%I_shop_idx on public.bk_%I(shop_id)',
      t, t);
  end loop;
end $$;
--  file instead of this section if starting fresh.)

create or replace function public.bk_my_role()
returns text language sql stable security definer set search_path = public
as $$ select role from public.bk_profiles
      where id = auth.uid() and active = true $$;
create or replace function public.bk_my_shop()
returns text language sql stable security definer set search_path = public
as $$ select shop_id from public.bk_profiles
      where id = auth.uid() and active = true $$;
create or replace function public.bk_is_super()
returns boolean language sql stable security definer set search_path = public
as $$ select coalesce(public.bk_my_role() = 'super_admin', false) $$;
create or replace function public.bk_can_write_shop(s text)
returns boolean language sql stable security definer set search_path = public
as $$ select public.bk_is_super()
        or (public.bk_my_role() in ('owner','operator')
            and public.bk_my_shop() = s) $$;
create or replace function public.bk_can_delete_shop(s text)
returns boolean language sql stable security definer set search_path = public
as $$ select public.bk_is_super()
        or (public.bk_my_role() = 'owner' and public.bk_my_shop() = s) $$;

-- Super Admin bootstrap trigger: Razanur's personal mobile.
create or replace function public.bk_profile_guard()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if new.ident = '01737845239' then
    new.role := 'super_admin';
  elsif tg_op = 'INSERT' and not public.bk_is_super() then
    new.role := 'pending';
  end if;
  return new;
end $$;
drop trigger if exists bk_profile_guard_trg on public.bk_profiles;
create trigger bk_profile_guard_trg
  before insert or update on public.bk_profiles
  for each row execute function public.bk_profile_guard();

-- RLS
alter table public.bk_shops enable row level security;
alter table public.bk_profiles enable row level security;
drop policy if exists bk_shops_read on public.bk_shops;
create policy bk_shops_read on public.bk_shops for select to authenticated
  using (public.bk_is_super() or id = public.bk_my_shop()
         or public.bk_my_role() = 'pending');
drop policy if exists bk_shops_write on public.bk_shops;
create policy bk_shops_write on public.bk_shops for all to authenticated
  using (public.bk_is_super()
         or (public.bk_my_role() = 'owner' and id = public.bk_my_shop()))
  with check (public.bk_is_super()
         or (public.bk_my_role() = 'owner' and id = public.bk_my_shop()));

drop policy if exists bk_profiles_read on public.bk_profiles;
create policy bk_profiles_read on public.bk_profiles for select
  to authenticated
  using (id = auth.uid() or public.bk_is_super()
         or (public.bk_my_role() = 'owner'
             and (shop_id = public.bk_my_shop() or role = 'pending')));
drop policy if exists bk_profiles_insert on public.bk_profiles;
create policy bk_profiles_insert on public.bk_profiles for insert
  to authenticated with check (id = auth.uid());
drop policy if exists bk_profiles_update on public.bk_profiles;
create policy bk_profiles_update on public.bk_profiles for update
  to authenticated
  using (public.bk_is_super()
         or (public.bk_my_role() = 'owner'
             and (shop_id = public.bk_my_shop() or role = 'pending')))
  with check (public.bk_is_super()
         or (public.bk_my_role() = 'owner'
             and shop_id = public.bk_my_shop()
             and role in ('owner','operator','pending')));

do $$
declare t text;
begin
  foreach t in array array['products','parties','purchases','sales',
                           'orders','expenses'] loop
    execute format('alter table public.bk_%I enable row level security', t);
    execute format('drop policy if exists bk_%I_read on public.bk_%I', t, t);
    execute format(
      'create policy bk_%I_read on public.bk_%I for select
         to authenticated using (public.bk_can_write_shop(shop_id))', t, t);
    execute format('drop policy if exists bk_%I_insert on public.bk_%I', t, t);
    execute format(
      'create policy bk_%I_insert on public.bk_%I for insert
         to authenticated with check (public.bk_can_write_shop(shop_id))',
      t, t);
    execute format('drop policy if exists bk_%I_update on public.bk_%I', t, t);
    execute format(
      'create policy bk_%I_update on public.bk_%I for update
         to authenticated using (public.bk_can_write_shop(shop_id))
         with check (public.bk_can_write_shop(shop_id))', t, t);
    execute format('drop policy if exists bk_%I_delete on public.bk_%I', t, t);
    execute format(
      'create policy bk_%I_delete on public.bk_%I for delete
         to authenticated using (public.bk_can_delete_shop(shop_id))',
      t, t);
  end loop;
end $$;

-- Costs (purchase price / profit): owner + super only, operator never.
alter table public.bk_costs enable row level security;
drop policy if exists bk_costs_all on public.bk_costs;
create policy bk_costs_all on public.bk_costs for all to authenticated
  using (public.bk_can_delete_shop(shop_id))
  with check (public.bk_can_delete_shop(shop_id));

-- Seed first shop: Dream Interior (board + interior modules on)
insert into public.bk_shops (id, name, name_en, type, modules)
values ('shop-dream', 'ড্রিম ইন্টেরিয়র', 'Dream Interior',
        'board_interior',
        '{"stock":true,"purchase":true,"sales":true,"orders":true,
          "dues":true,"expenses":true,"reports":true,"board":true}')
on conflict (id) do nothing;
