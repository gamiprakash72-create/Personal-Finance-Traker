-- OPTIONAL extra protection (NOT run or tested by the upgrade author: I had no Supabase project to test against).
-- The app already refuses to serve data to anyone but the registered owner (see schema.sql, pft_is_owner + Row Level Security),
-- and the instructions tell you to switch OFF "Allow new users to sign up". This file adds a database-level backstop: once ONE user
-- exists, creating any other auth user fails, even if the dashboard setting is changed by mistake.
-- Run it ONLY after you have created your owner user. Read it first. To undo:  drop trigger pft_block_extra_users on auth.users;
create or replace function public.pft_block_extra_users() returns trigger
language plpgsql security definer set search_path = public, auth as $$
begin
  if exists (select 1 from auth.users) then
    raise exception 'Sign-ups are closed: this is a single-owner app';
  end if;
  return new;
end $$;
drop trigger if exists pft_block_extra_users on auth.users;
create trigger pft_block_extra_users before insert on auth.users for each row execute function public.pft_block_extra_users();
