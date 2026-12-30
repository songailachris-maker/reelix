-- Reelix database setup
-- Paste all of this into Supabase > SQL Editor > New query, then click Run. Safe to run again.

-- 1. Profiles: one row per user, holds plan and credits
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  stripe_customer_id text unique,
  plan text,                      -- e.g. starter_monthly, business_1600_yearly
  plan_name text,                 -- e.g. Starter, Business 1,600
  plan_interval text,             -- month or year
  plan_credits int not null default 0,
  subscription_id text,
  subscription_status text,       -- active, past_due, canceled ...
  period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  next_grant_at timestamptz,      -- yearly plans get credits every month
  credits int not null default 0,        -- this month's plan credits (reset each month)
  topup_credits int not null default 0,  -- bought credits (never expire while subscribed)
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Credit history (also stops the same payment being counted twice)
create table if not exists public.credit_events (
  id bigserial primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  delta int not null,
  reason text not null,
  ref text unique,
  created_at timestamptz not null default now()
);

-- 3. Generated images
create table if not exists public.generations (
  id uuid primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null default 'image',
  mode text,
  prompt text,
  ratio text,
  credits int not null default 0,
  path text,
  width int,
  height int,
  created_at timestamptz not null default now()
);
create index if not exists generations_user_idx on public.generations(user_id, created_at desc);

-- Browsers never read these tables directly; the website's server does it with the secret key.
alter table public.profiles enable row level security;
alter table public.credit_events enable row level security;
alter table public.generations enable row level security;

-- 4. Create a profile automatically for every new login
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email) values (new.id, new.email) on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();
insert into public.profiles (id, email) select id, email from auth.users on conflict (id) do nothing;

-- 5. Spend credits (plan credits first, then bought credits). Fails if there aren't enough.
create or replace function public.spend_credits(p_user uuid, p_amount int, p_reason text, p_ref text)
returns int language plpgsql security definer set search_path = public as $$
declare c int; t int; from_plan int;
begin
  select credits, topup_credits into c, t from profiles where id = p_user for update;
  if c is null then raise exception 'no_profile'; end if;
  if c + t < p_amount then raise exception 'insufficient_credits'; end if;
  from_plan := least(c, p_amount);
  update profiles set credits = c - from_plan, topup_credits = t - (p_amount - from_plan), updated_at = now() where id = p_user;
  insert into credit_events (user_id, delta, reason, ref) values (p_user, -p_amount, p_reason, p_ref);
  return c + t - p_amount;
end $$;

-- 6. Give credits back when a generation fails
create or replace function public.refund_credits(p_user uuid, p_amount int, p_ref text)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into credit_events (user_id, delta, reason, ref) values (p_user, p_amount, 'refund', p_ref) on conflict (ref) do nothing;
  if found then update profiles set credits = credits + p_amount, updated_at = now() where id = p_user; end if;
end $$;

-- 7. Monthly plan credits: resets this month's credits to the plan amount (counted once per ref)
create or replace function public.grant_plan_credits(p_user uuid, p_amount int, p_ref text)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  insert into credit_events (user_id, delta, reason, ref) values (p_user, p_amount, 'plan', p_ref) on conflict (ref) do nothing;
  if not found then return false; end if;
  update profiles set credits = p_amount, updated_at = now() where id = p_user;
  return true;
end $$;

-- 8. Bought credits (top-ups), counted once per payment
create or replace function public.add_topup_credits(p_user uuid, p_amount int, p_ref text)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  insert into credit_events (user_id, delta, reason, ref) values (p_user, p_amount, 'topup', p_ref) on conflict (ref) do nothing;
  if not found then return false; end if;
  update profiles set topup_credits = topup_credits + p_amount, updated_at = now() where id = p_user;
  return true;
end $$;

-- 9. Yearly plans: give the next month's credits when they're due (run daily by the website)
create or replace function public.grant_due_yearly_credits()
returns int language plpgsql security definer set search_path = public as $$
declare r record; n int := 0;
begin
  for r in select * from profiles
    where plan_interval = 'year' and subscription_status in ('active', 'trialing')
      and next_grant_at is not null and next_grant_at <= now()
      and (period_end is null or next_grant_at < period_end)
    for update
  loop
    insert into credit_events (user_id, delta, reason, ref)
      values (r.id, r.plan_credits, 'plan', 'yearly:' || r.id || ':' || to_char(r.next_grant_at, 'YYYY-MM-DD'))
      on conflict (ref) do nothing;
    update profiles set credits = r.plan_credits, next_grant_at = r.next_grant_at + interval '1 month', updated_at = now() where id = r.id;
    n := n + 1;
  end loop;
  return n;
end $$;

-- Only the website's server (secret key) may call these
revoke all on function public.spend_credits(uuid, int, text, text) from public, anon, authenticated;
revoke all on function public.refund_credits(uuid, int, text) from public, anon, authenticated;
revoke all on function public.grant_plan_credits(uuid, int, text) from public, anon, authenticated;
revoke all on function public.add_topup_credits(uuid, int, text) from public, anon, authenticated;
revoke all on function public.grant_due_yearly_credits() from public, anon, authenticated;

-- 10. Private storage for full-resolution images
insert into storage.buckets (id, name, public) values ('generations', 'generations', false) on conflict (id) do nothing;

-- 11. Let the website's server (secret key = service_role) use the tables and functions.
--     Newer Supabase projects don't grant this automatically. Browsers (anon) get nothing.
grant usage on schema public to service_role;
grant select, insert, update, delete on public.profiles, public.credit_events, public.generations to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on function public.spend_credits(uuid, int, text, text) to service_role;
grant execute on function public.refund_credits(uuid, int, text) to service_role;
grant execute on function public.grant_plan_credits(uuid, int, text) to service_role;
grant execute on function public.add_topup_credits(uuid, int, text) to service_role;
grant execute on function public.grant_due_yearly_credits() to service_role;
revoke all on public.profiles, public.credit_events, public.generations from anon, authenticated;

-- 12. Video generation (same as video-setup.sql)
alter table public.generations add column if not exists status text;            -- processing, saving, done, failed (empty for images)
alter table public.generations add column if not exists model text;             -- standard, fullhd, premium, ultra
alter table public.generations add column if not exists duration int;           -- seconds
alter table public.generations add column if not exists fal_status_url text;
alter table public.generations add column if not exists fal_response_url text;
alter table public.generations add column if not exists external_url text;      -- fallback link if the copy to storage failed
alter table public.generations add column if not exists error text;
alter table public.generations add column if not exists claimed_at timestamptz;
alter table public.generations add column if not exists updated_at timestamptz;
create index if not exists generations_processing_idx on public.generations(status) where status in ('processing','saving');
grant select, insert, update, delete on public.generations to service_role;
