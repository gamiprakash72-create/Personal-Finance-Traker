-- Personal Finance Tracker 1.3.2 - Supabase schema (run once in the Supabase SQL editor on a NEW project).
-- Already on 1.3.0/1.2.0? Run supabase/migrations/002_132_notes_and_stale_guard.sql instead (safe to run more than once).
-- Security model: every row belongs to ONE owner. Row Level Security is enforced by Postgres itself, so the
-- browser (which only holds the public anon key + the owner's login token) can never read or write anyone
-- else's rows, and nobody except the registered owner can read or write at all.
-- STEPS: 1) Authentication > Users > Add user (your email + a strong password).
--        2) Authentication > Providers > Email: turn OFF "Allow new users to sign up".
--        3) Paste and run this whole file. The last statement registers the FIRST user as the owner.

create table if not exists public.pft_owner (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.pft_owner enable row level security;
-- no policies on pft_owner: nobody can read/write it through the API. It is only consulted by the policy function below.

create or replace function public.pft_is_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.pft_owner o where o.user_id = auth.uid());
$$;
revoke all on function public.pft_is_owner() from public;
grant execute on function public.pft_is_owner() to authenticated;

create table if not exists public.pft_records (
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind       text not null check (kind in ('account','stmt','meta','keyinfo','backup','note','ntrash')),
  rec_id     text not null check (rec_id ~ '^[A-Za-z0-9_:\-]{1,80}$'),
  payload    text not null check (length(payload) <= 12000000),   -- AES-GCM ciphertext (base64); server never sees plaintext
  deleted    boolean not null default false,                        -- tombstone so deletions sync between devices
  client_mod bigint,                                                 -- device-side last-change time (ms). Used ONLY by pft_guard_stale below; not sensitive
  updated_at timestamptz not null default now(),
  primary key (user_id, kind, rec_id)
);
create index if not exists pft_records_updated on public.pft_records (user_id, updated_at);

create or replace function public.pft_touch() returns trigger language plpgsql as $$
begin new.updated_at := now(); new.user_id := auth.uid(); return new; end $$;
drop trigger if exists pft_touch on public.pft_records;
create trigger pft_touch before insert or update on public.pft_records
  for each row execute function public.pft_touch();

-- 1.3.2: an OLDER copy from a device must never overwrite NEWER cloud data. If an update carries a client_mod that is
-- older than the stored one, the update is silently skipped (the device pulls the newer version on its next sync).
-- (Trigger name sorts before pft_touch, so a skipped update does not even bump updated_at.)
create or replace function public.pft_guard_stale() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' and new.client_mod is not null and old.client_mod is not null and new.client_mod < old.client_mod then
    return null;
  end if;
  return new;
end $$;
drop trigger if exists pft_guard_stale on public.pft_records;
create trigger pft_guard_stale before update on public.pft_records
  for each row execute function public.pft_guard_stale();

alter table public.pft_records enable row level security;
alter table public.pft_records force row level security;
drop policy if exists pft_sel on public.pft_records; drop policy if exists pft_ins on public.pft_records;
drop policy if exists pft_upd on public.pft_records; drop policy if exists pft_del on public.pft_records;
create policy pft_sel on public.pft_records for select to authenticated using (user_id = auth.uid() and public.pft_is_owner());
create policy pft_ins on public.pft_records for insert to authenticated with check (user_id = auth.uid() and public.pft_is_owner());
create policy pft_upd on public.pft_records for update to authenticated using (user_id = auth.uid() and public.pft_is_owner()) with check (user_id = auth.uid() and public.pft_is_owner());
create policy pft_del on public.pft_records for delete to authenticated using (user_id = auth.uid() and public.pft_is_owner());
revoke all on public.pft_records from anon;
grant select, insert, update, delete on public.pft_records to authenticated;

-- Register the first (and only) user as the owner. Re-running is harmless.
insert into public.pft_owner (user_id)
select id from auth.users order by created_at limit 1
on conflict do nothing;
