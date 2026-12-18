-- Personal Finance Tracker 1.2.0/1.3.0 -> 1.3.2 migration. Safe to run more than once. No data is modified or deleted.
-- What it does: (1) allows the new record kinds 'note' and 'ntrash' (every Notes entry is now its own record),
--               (2) adds client_mod and a trigger so an OLDER device copy can never overwrite NEWER cloud data.
-- Run it in the Supabase SQL editor. Back up first (Settings > Download backup in the app).

do $$ declare c text; begin
  for c in select conname from pg_constraint
           where conrelid = 'public.pft_records'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%kind%'
  loop execute format('alter table public.pft_records drop constraint %I', c); end loop;
end $$;
alter table public.pft_records add constraint pft_records_kind_check
  check (kind in ('account','stmt','meta','keyinfo','backup','note','ntrash'));

alter table public.pft_records add column if not exists client_mod bigint;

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
