-- Reelix: owner dashboard (visitor counts + one summary function).
-- Run once in Supabase > SQL Editor > New query > Run. Safe to run again.

-- 1. Site events: page views, free images, checkouts opened. No cookies, no IP addresses:
--    "visitor" is a code that changes every day, so a visitor can't be followed across days.
create table if not exists public.site_events (
  id bigserial primary key,
  ts timestamptz not null default now(),
  name text not null,            -- view, free_image, checkout
  path text,
  ref text,                      -- website the visitor came from (host only)
  country text,
  device text,                   -- mobile or desktop
  visitor text,
  user_id uuid
);
create index if not exists site_events_ts_idx on public.site_events(ts);
alter table public.site_events enable row level security;
grant select, insert, update, delete on public.site_events to service_role;
grant usage, select on sequence public.site_events_id_seq to service_role;
revoke all on public.site_events from anon, authenticated;

-- 2. One call that sums everything up for the dashboard
create or replace function public.admin_stats(p_days int)
returns jsonb language sql security definer set search_path = public as $$
with
  since as (select (current_date - (p_days - 1))::date as d0),
  days as (select generate_series((select d0 from since), current_date, interval '1 day')::date as d),
  ev as (select * from site_events where ts >= (select d0 from since)),
  gen as (select * from generations where created_at >= (select d0 from since)),
  prof as (select * from profiles),
  cost as (
    select created_at::date as d,
      case when kind = 'video' then
        case when coalesce(status, 'done') = 'done' then coalesce(duration, 5) *
          case model when 'fullhd' then 0.20 when 'premium' then 0.3034 when 'ultra' then 0.473 else 0.10 end
        else 0 end
      else 0.04 end as usd
    from gen
    union all
    select ts::date, 0.04 from ev where name = 'free_image'
  )
select jsonb_build_object(
  'days', p_days,
  'daily', (select jsonb_agg(jsonb_build_object(
      'd', days.d,
      'views', (select count(*) from ev where name = 'view' and ts::date = days.d),
      'visitors', (select count(distinct visitor) from ev where name = 'view' and ts::date = days.d),
      'signups', (select count(*) from prof where created_at::date = days.d),
      'images', (select count(*) from gen where kind = 'image' and created_at::date = days.d),
      'videos', (select count(*) from gen where kind = 'video' and coalesce(status,'done') = 'done' and created_at::date = days.d),
      'free_images', (select count(*) from ev where name = 'free_image' and ts::date = days.d),
      'ai_cost', (select coalesce(round(sum(usd)::numeric, 2), 0) from cost where cost.d = days.d)
    ) order by days.d) from days),
  'totals', jsonb_build_object(
      'views', (select count(*) from ev where name = 'view'),
      'visitors', (select count(distinct visitor || ts::date) from ev where name = 'view'),
      'free_images', (select count(*) from ev where name = 'free_image'),
      'signups', (select count(*) from prof where created_at >= (select d0 from since)),
      'checkouts', (select count(*) from ev where name = 'checkout'),
      'images', (select count(*) from gen where kind = 'image'),
      'videos', (select count(*) from gen where kind = 'video' and coalesce(status,'done') = 'done'),
      'videos_failed', (select count(*) from gen where kind = 'video' and status = 'failed'),
      'ai_cost', (select coalesce(round(sum(usd)::numeric, 2), 0) from cost),
      'users_all_time', (select count(*) from prof)
  ),
  'plans', (select coalesce(jsonb_agg(jsonb_build_object('plan', coalesce(plan_name, plan), 'count', n) order by n desc), '[]')
            from (select plan, max(plan_name) as plan_name, count(*) n from prof
                  where subscription_status in ('active','trialing','past_due') and plan is not null group by plan) x),
  'pages', (select coalesce(jsonb_agg(jsonb_build_object('k', path, 'n', n) order by n desc), '[]')
            from (select path, count(*) n from ev where name = 'view' group by path order by n desc limit 10) x),
  'sources', (select coalesce(jsonb_agg(jsonb_build_object('k', ref, 'n', n) order by n desc), '[]')
            from (select coalesce(nullif(ref, ''), 'Direct or unknown') ref, count(distinct visitor || ts::date) n from ev where name = 'view' group by 1 order by n desc limit 10) x),
  'countries', (select coalesce(jsonb_agg(jsonb_build_object('k', country, 'n', n) order by n desc), '[]')
            from (select coalesce(nullif(country, ''), '??') country, count(distinct visitor || ts::date) n from ev where name = 'view' group by 1 order by n desc limit 10) x),
  'devices', (select coalesce(jsonb_agg(jsonb_build_object('k', device, 'n', n) order by n desc), '[]')
            from (select coalesce(device, 'desktop') device, count(distinct visitor || ts::date) n from ev where name = 'view' group by 1) x),
  'recent_signups', (select coalesce(jsonb_agg(jsonb_build_object('email', email, 'plan', plan_name, 'at', created_at) order by created_at desc), '[]')
            from (select email, plan_name, created_at from prof order by created_at desc limit 10) x)
);
$$;
revoke execute on function public.admin_stats(int) from public, anon, authenticated;
grant execute on function public.admin_stats(int) to service_role;
