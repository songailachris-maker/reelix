-- Reelix: switch on video generation. Run once in Supabase > SQL Editor > New query > Run.
-- Safe to run again.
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
