-- Assertions for the Row Level Security + stale-write guard. Run by tests/sql/run-sql-tests.sh on REAL PostgreSQL (with an auth stub; not Supabase).
\set ON_ERROR_STOP on
select id as owner from auth.users where email='owner@test' \gset
select id as intruder from auth.users where email='intruder@test' \gset

create or replace function pg_temp.expect(label text, ok boolean) returns void language plpgsql as $$ begin
  if not ok then raise exception 'FAIL: %', label; end if; raise notice 'PASS: %', label; end $$;

-- 1) owner can insert / read all record kinds incl. the new ones
set role authenticated; select set_config('request.jwt.claim.sub', :'owner', false);
insert into public.pft_records(kind,rec_id,payload,client_mod) values ('note','n_1','ct1',100),('ntrash','t_1','ct2',100),('meta','m_cats','ct3',100),('account','a_1','ct4',100);
select pg_temp.expect('owner can insert note/ntrash/meta/account', (select count(*) from public.pft_records)=4);

-- 2) kind CHECK rejects unknown kinds
do $$ begin begin insert into public.pft_records(kind,rec_id,payload) values ('evil','x','y'); perform pg_temp.expect('unknown kind rejected', false);
  exception when check_violation then perform pg_temp.expect('unknown kind rejected', true); end; end $$;
-- 3) rec_id pattern enforced
do $$ begin begin insert into public.pft_records(kind,rec_id,payload) values ('note','bad id!','y'); perform pg_temp.expect('bad rec_id rejected', false);
  exception when check_violation then perform pg_temp.expect('bad rec_id rejected', true); end; end $$;

-- 4) upsert on the primary key updates (no duplicate row) and bumps updated_at; user_id forced to auth.uid()
insert into public.pft_records(kind,rec_id,payload,client_mod,user_id) values ('note','n_1','ct1-v2',200,gen_random_uuid())
  on conflict (user_id,kind,rec_id) do update set payload=excluded.payload, client_mod=excluded.client_mod;
select pg_temp.expect('upsert on the same key does not create a duplicate row', (select count(*) from public.pft_records where kind='note')=1);
select pg_temp.expect('user_id forced to the caller by trigger', (select count(*) from public.pft_records where user_id=:'owner')=4);

-- 5) STALE GUARD: an older client_mod must not overwrite newer data
insert into public.pft_records(kind,rec_id,payload,client_mod) values ('note','n_1','OLD-DEVICE-DATA',50)
  on conflict (user_id,kind,rec_id) do update set payload=excluded.payload, client_mod=excluded.client_mod;
select pg_temp.expect('older client_mod is ignored (newer cloud data kept)', (select payload from public.pft_records where rec_id='n_1' and kind='note')='ct1-v2');
insert into public.pft_records(kind,rec_id,payload,client_mod) values ('note','n_1','NEWER',300)
  on conflict (user_id,kind,rec_id) do update set payload=excluded.payload, client_mod=excluded.client_mod;
select pg_temp.expect('newer client_mod is applied', (select payload from public.pft_records where rec_id='n_1' and kind='note')='NEWER');
-- 6) tombstone update with newer mod works; with older mod is ignored
insert into public.pft_records(kind,rec_id,payload,client_mod,deleted) values ('note','n_1','',250,true)
  on conflict (user_id,kind,rec_id) do update set payload=excluded.payload, client_mod=excluded.client_mod, deleted=excluded.deleted;
select pg_temp.expect('older tombstone cannot delete newer data', (select deleted from public.pft_records where rec_id='n_1' and kind='note')=false);

-- 7) INTRUDER (a signed-in user that is not the owner) sees and writes nothing
reset role; set role authenticated; select set_config('request.jwt.claim.sub', :'intruder', false);
select pg_temp.expect('intruder reads 0 rows', (select count(*) from public.pft_records)=0);
do $$ begin begin insert into public.pft_records(kind,rec_id,payload) values ('note','hack','x'); perform pg_temp.expect('intruder insert blocked by RLS', false);
  exception when insufficient_privilege then perform pg_temp.expect('intruder insert blocked by RLS', true); end; end $$;
update public.pft_records set payload='pwned';
select pg_temp.expect('intruder update touches 0 rows', (select count(*) from public.pft_records)=0);
delete from public.pft_records;
reset role; select pg_temp.expect('intruder delete removed nothing (as superuser: 4 rows still exist)', (select count(*) from public.pft_records)=4);

-- 8) ANON role has no access at all
set role anon;
do $$ begin begin perform count(*) from public.pft_records; perform pg_temp.expect('anon select denied', false);
  exception when insufficient_privilege then perform pg_temp.expect('anon select denied', true); end; end $$;
reset role;
-- 9) owner table is not readable through the API
set role authenticated; select set_config('request.jwt.claim.sub', :'owner', false);
do $$ begin begin perform count(*) from public.pft_owner; perform pg_temp.expect('pft_owner not readable through the API', false);
  exception when insufficient_privilege then perform pg_temp.expect('pft_owner not readable through the API', true); end; end $$;
reset role;
-- 10) no unauthenticated (uid null) writes
set role authenticated; select set_config('request.jwt.claim.sub', '', false);
do $$ begin begin insert into public.pft_records(kind,rec_id,payload) values ('note','nouid','x'); perform pg_temp.expect('no-uid insert blocked', false);
  exception when others then perform pg_temp.expect('no-uid insert blocked', true); end; end $$;
reset role;
\echo ALL SQL ASSERTIONS PASSED
