-- Run by scripts/db-test.sh against a throwaway local Postgres. Each block raises on failure.
\set ON_ERROR_STOP 1
create or replace function pg_temp.as_user(uid text) returns void language sql as
$$ select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, false) $$;
create or replace function pg_temp.ok(cond boolean, msg text) returns void language plpgsql as
$$ begin if not cond then raise exception 'FAIL: %', msg; end if; raise notice 'ok - %', msg; end $$;

set role authenticated;

-- 1. Officer at Merchant Square can submit to their site's book.
select pg_temp.as_user('user_aisha');
select public.submit_occurrence_entry('30000000-0000-4000-8000-000000000001', 'patrol', 'External patrol complete. All fire exits secure.', now() - interval '10 minutes');
select public.submit_occurrence_entry('30000000-0000-4000-8000-000000000001', 'visitor', 'Contractor signed in for alarm service.', now() - interval '5 minutes');
select pg_temp.ok((select count(*) from public.occurrence_entries) = 2, 'officer sees entries at assigned site');
select pg_temp.ok((select max(entry_no) from public.occurrence_entries) = 2, 'entries numbered gaplessly');

-- 2. Officer cannot write to a site they are not assigned to (error looks like not found).
do $$ begin
  perform public.submit_occurrence_entry('30000000-0000-4000-8000-000000000002', 'other', 'should fail', now());
  raise exception 'FAIL: officer wrote to unassigned site';
exception when sqlstate 'P0002' then raise notice 'ok - officer blocked at unassigned site'; end $$;

-- 3. Nobody can edit or delete a submitted entry, even with a direct statement.
do $$ begin
  update public.occurrence_entries set body = 'tampered';
  if found then raise exception 'FAIL: update went through'; end if;
  raise notice 'ok - update affected no rows (no policy)';
exception when insufficient_privilege then raise notice 'ok - update refused'; end $$;
do $$ begin
  delete from public.occurrence_entries;
  if found then raise exception 'FAIL: delete went through'; end if;
  raise notice 'ok - delete affected no rows';
exception when insufficient_privilege then raise notice 'ok - delete refused'; end $$;

-- 4. Officer amends own entry; amendments are append-only.
select public.amend_occurrence_entry((select id from public.occurrence_entries where entry_no = 1), 'Wrong gate number', 'External patrol complete. Gate 3 chain intact.');
select pg_temp.ok((select count(*) from public.occurrence_entry_amendments) = 1, 'amendment stored');

-- 5. Supervisor reviews; admin at the other company sees nothing.
select pg_temp.as_user('user_callum');
select public.review_occurrence_entry((select id from public.occurrence_entries where entry_no = 2), 'Checked');
select pg_temp.ok((select count(*) from public.occurrence_entry_reviews) = 1, 'supervisor review stored');
select pg_temp.ok(public.verify_occurrence_chain('30000000-0000-4000-8000-000000000001'), 'hash chain verifies');

select pg_temp.as_user('user_raven_admin');
select pg_temp.ok((select count(*) from public.occurrence_entries) = 0, 'other organisation sees no entries');
select pg_temp.ok((select count(*) from public.occurrence_books) = 1, 'other organisation sees only its own book');
select pg_temp.ok((select count(*) from public.organisations) = 1, 'other organisation sees only itself');
select pg_temp.ok(public.current_branding('00000000-0000-4000-8000-000000000001') is null, 'cannot read another organisation''s branding');
select pg_temp.ok((select count(*) from public.audit_events where organisation_id <> '00000000-0000-4000-8000-000000000002') = 0, 'cannot read another organisation''s audit');
do $$ begin
  perform public.publish_branding('00000000-0000-4000-8000-000000000001');
  raise exception 'FAIL: published another org branding';
exception when insufficient_privilege then raise notice 'ok - cannot publish another organisation''s branding'; end $$;

-- 6. Branding: officer cannot change it; admin drafts and publishes; history kept.
select pg_temp.as_user('user_aisha');
select pg_temp.ok((public.current_branding('00000000-0000-4000-8000-000000000001')->>'displayName') = 'Northgate Security', 'member reads own published branding');
select pg_temp.ok((select count(*) from public.org_branding) = 0, 'officer cannot see the draft row');
do $$ begin
  perform public.save_branding_draft('00000000-0000-4000-8000-000000000001', '{"displayName":"Hacked"}');
  raise exception 'FAIL: officer saved branding';
exception when insufficient_privilege then raise notice 'ok - officer cannot change branding'; end $$;

select pg_temp.as_user('user_morag');
select public.save_branding_draft('00000000-0000-4000-8000-000000000001', '{"displayName":"Northgate Security","colours":{"primary":"#0B1F3A","secondary":"#1E4D8C","accent":"#D4A72C"}}');
select pg_temp.ok(public.publish_branding('00000000-0000-4000-8000-000000000001') = 2, 'admin publishes version 2');
select pg_temp.ok((select count(*) from public.org_branding_history) = 1, 'history row written');

-- 7. Audit: admin reads own org's chain, nobody can alter it.
select pg_temp.ok((select count(*) from public.audit_events) >= 5, 'admin reads audit events');
do $$ begin
  delete from public.audit_events;
  if found then raise exception 'FAIL: audit deleted'; end if;
  raise notice 'ok - audit delete affected no rows';
exception when insufficient_privilege then raise notice 'ok - audit delete refused'; end $$;

reset role;
-- 8. Even the database owner cannot change a submitted entry.
do $$ begin
  update public.occurrence_entries set body = 'owner tamper';
  raise exception 'FAIL: owner changed an entry';
exception when insufficient_privilege then raise notice 'ok - owner blocked by immutability trigger'; end $$;
select 'ALL TESTS PASSED' as result;
