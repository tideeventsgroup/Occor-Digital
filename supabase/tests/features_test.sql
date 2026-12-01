-- Run by scripts/db-test.sh after the module tests. Proves the 0006 rules: investigators only reach assigned cases,
-- client users only see the client-safe portal, attachments follow the record's own access, invitations are
-- admin-only, live cursor and welfare escalation.
\set ON_ERROR_STOP 1
create or replace function pg_temp.as_user(uid text) returns void language sql as
$$ select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, false) $$;
create or replace function pg_temp.ok(cond boolean, msg text) returns void language plpgsql as
$$ begin if not cond then raise exception 'FAIL: %', msg; end if; raise notice 'ok - %', msg; end $$;
\set N '00000000-0000-4000-8000-000000000001'
\set MSQ '20000000-0000-4000-8000-000000000001'
\set HPO '20000000-0000-4000-8000-000000000002'

reset role;
select set_config('request.jwt.claims', '', false);
insert into public.clients (id, organisation_id, name) values ('40000000-0000-4000-8000-000000000001', :'N', 'Merchant Square Management');
update public.sites set client_id = '40000000-0000-4000-8000-000000000001' where id = :'MSQ';
insert into public.memberships (id, organisation_id, user_id, display_name, roles) values
  ('10000000-0000-4000-8000-000000000011', :'N', 'user_ines', 'Ines Murray', '{investigator}');
insert into public.memberships (id, organisation_id, user_id, display_name, roles, client_id, membership_type) values
  ('10000000-0000-4000-8000-000000000012', :'N', 'user_lorna', 'Lorna Bain', '{client_user}', '40000000-0000-4000-8000-000000000001', 'client');
insert into public.incidents (id, organisation_id, site_id, title, category, severity, occurred_at, description, client_summary) values
  ('50000000-0000-4000-8000-000000000001', :'N', :'MSQ', 'Theft at pharmacy', 'Theft', 'Medium', now() - interval '1 day', 'Officer full account with names', 'Theft, items recovered'),
  ('50000000-0000-4000-8000-000000000002', :'N', :'MSQ', 'Fire exit blocked', 'Other', 'High', now() - interval '2 hours', 'Internal detail', null),
  ('50000000-0000-4000-8000-000000000003', :'N', :'HPO', 'Barrier damaged', 'Damage', 'Low', now() - interval '3 hours', 'Other client', 'Barrier damaged');
insert into public.cases (id, organisation_id, title, incident_id) values
  ('60000000-0000-4000-8000-000000000001', :'N', 'Repeat thefts', '50000000-0000-4000-8000-000000000001'),
  ('60000000-0000-4000-8000-000000000002', :'N', 'Staff complaint', null);
insert into public.evidence (organisation_id, case_id, description) values
  (:'N', '60000000-0000-4000-8000-000000000001', 'CCTV export'), (:'N', '60000000-0000-4000-8000-000000000002', 'Statement');
insert into public.case_assignments (organisation_id, case_id, membership_id) values
  (:'N', '60000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000011');
insert into public.employees (id, organisation_id, full_name, email) values ('70000000-0000-4000-8000-000000000001', :'N', 'Jamie Lindsay', 'jamie@northgate.example');

set role authenticated;

-- ---------- investigators: case scope ----------
select pg_temp.as_user('user_ines');
select pg_temp.ok((select count(*) from public.cases) = 1, 'investigator sees only the assigned case');
select pg_temp.ok((select count(*) from public.evidence) = 1, 'investigator sees only evidence for the assigned case');
select pg_temp.ok((select count(*) from public.incidents) = 1, 'investigator sees only the incident linked to the assigned case');
insert into public.evidence (organisation_id, case_id, description) values (:'N', '60000000-0000-4000-8000-000000000001', 'Witness statement');
select pg_temp.ok(true, 'investigator adds evidence to the assigned case');
do $$ begin
  insert into public.evidence (organisation_id, case_id, description) values ('00000000-0000-4000-8000-000000000001', '60000000-0000-4000-8000-000000000002', 'x');
  raise exception 'FAIL: evidence added to an unassigned case';
exception when insufficient_privilege then raise notice 'ok - investigator cannot add evidence to another case'; end $$;
do $$ begin
  insert into public.case_assignments (organisation_id, case_id, membership_id) values ('00000000-0000-4000-8000-000000000001', '60000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000011');
  raise exception 'FAIL: investigator assigned themselves';
exception when insufficient_privilege then raise notice 'ok - investigator cannot assign themselves to a case'; end $$;
select pg_temp.ok((select count(*) from public.occurrence_entries) = 0, 'investigator cannot read occurrence books through case scope');

select pg_temp.as_user('user_morag');
insert into public.case_assignments (organisation_id, case_id, membership_id) values (:'N', '60000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000011');
select pg_temp.ok((select count(*) from public.audit_events where action = 'cases.assigned' and actor_user_id = 'user_morag') = 1, 'case assignment audited');
select pg_temp.as_user('user_ines');
select pg_temp.ok((select count(*) from public.cases) = 2, 'investigator sees a case once an admin assigns it');

-- ---------- client portal ----------
select pg_temp.as_user('user_lorna');
select pg_temp.ok((select count(*) from public.incidents) = 0, 'client user cannot read incident reports directly');
select pg_temp.ok((select count(*) from public.sites) = 1, 'client user sees only their client''s site');
select pg_temp.ok((select count(*) from public.clients) = 0, 'client user cannot read the client list');
select public.client_portal(:'N') as portal \gset
select pg_temp.ok(jsonb_array_length((:'portal')::jsonb->'incidents') >= 2 and not exists (select 1 from jsonb_array_elements((:'portal')::jsonb->'incidents') x where x->>'site_id' <> :'MSQ'), 'portal lists incidents at the client''s sites only');
select pg_temp.ok(position('Officer full account' in :'portal') = 0, 'portal never includes the officer''s full description');
select pg_temp.ok(position('Theft, items recovered' in :'portal') > 0, 'portal shows the client summary');
select public.client_raise_enquiry(:'N', 'Extra cover', 'Can we add an officer on Thursdays?') as enq_ref \gset
select pg_temp.ok(:'enq_ref' ~ '^ENQ-', 'client raises an enquiry with a reference');
select pg_temp.ok(jsonb_array_length(public.client_portal(:'N')->'enquiries') = 1, 'client sees their enquiry in the portal');
select pg_temp.as_user('user_aisha');
do $$ begin perform public.client_portal('00000000-0000-4000-8000-000000000001'); raise exception 'FAIL: officer opened the portal';
exception when sqlstate 'P0002' then raise notice 'ok - staff without portal access are refused'; end $$;

-- ---------- attachments ----------
select pg_temp.as_user('user_aisha');
insert into public.incidents (id, organisation_id, site_id, title, category, severity, occurred_at, description) values
  ('50000000-0000-4000-8000-000000000009', :'N', :'MSQ', 'Slip in food court', 'Medical', 'Low', now(), 'Customer slipped, first aid given');
insert into public.attachments (organisation_id, entity, record_id, file_name, content_type, size_bytes, sha256, storage_path, content, scan_status)
  values (:'N', 'incidents', '50000000-0000-4000-8000-000000000009', 'photo.jpg', 'image/jpeg', 1000, repeat('a', 64), 'ignored', '\x00'::bytea, 'clean');
select pg_temp.ok((select scan_status from public.attachments) = 'pending', 'a new file is always pending until the server scans it');
select pg_temp.ok((select storage_path from public.attachments) like '00000000-0000-4000-8000-000000000001/incidents/50000000-0000-4000-8000-000000000009/%', 'storage path is set by the database');
do $$ begin
  insert into public.attachments (organisation_id, entity, record_id, file_name, content_type, size_bytes, sha256, storage_path, content)
  values ('00000000-0000-4000-8000-000000000001', 'incidents', '50000000-0000-4000-8000-000000000003', 'x.jpg', 'image/jpeg', 1, repeat('a', 64), 'x', '\x00'::bytea);
  raise exception 'FAIL: attached a file to a record the officer cannot see';
exception when insufficient_privilege then raise notice 'ok - cannot attach to a record you cannot see'; end $$;
do $$ begin
  update public.attachments set scan_status = 'clean';
  raise exception 'FAIL: officer marked a file clean';
exception when insufficient_privilege then raise notice 'ok - users cannot change a file''s scan result'; end $$;
do $$ begin perform public.log_attachment_download((select id from public.attachments limit 1)); raise exception 'FAIL: pending file downloadable';
exception when sqlstate 'P0002' then raise notice 'ok - a file cannot be downloaded before it is scanned clean'; end $$;
do $$ begin
  insert into public.attachments (organisation_id, entity, record_id, file_name, content_type, size_bytes, sha256, storage_path, content)
  values ('00000000-0000-4000-8000-000000000001', 'memberships', '10000000-0000-4000-8000-000000000001', 'x.jpg', 'image/jpeg', 1, repeat('a', 64), 'x', '\x00'::bytea);
  raise exception 'FAIL: attached to a non-record table';
exception when insufficient_privilege or sqlstate '22023' then raise notice 'ok - files only attach to record types that allow them'; end $$;
reset role;
update public.attachments set scan_status = 'clean', scanner = 'test';
set role authenticated;
select pg_temp.as_user('user_aisha');
select public.log_attachment_download((select id from public.attachments limit 1));
select pg_temp.ok(true, 'clean file can be downloaded');
select pg_temp.as_user('user_morag');
select pg_temp.ok((select count(*) from public.audit_events where action = 'attachments.downloaded') = 1, 'every download is in the evidence access log');
select pg_temp.as_user('user_ines');
select pg_temp.ok((select count(*) from public.attachments) = 0, 'investigator cannot see files on records outside their cases');
select pg_temp.as_user('user_raven_admin');
select pg_temp.ok((select count(*) from public.attachments) = 0, 'other organisation sees no files');

-- ---------- invitations ----------
select pg_temp.as_user('user_morag');
insert into public.invitations (organisation_id, email, roles, site_ids, employee_id)
  values (:'N', 'Jamie@Northgate.example', '{officer}', array[:'MSQ']::uuid[], '70000000-0000-4000-8000-000000000001');
select pg_temp.ok((select email from public.invitations) = 'jamie@northgate.example', 'invitation saved with a normalised email');
do $$ begin
  insert into public.invitations (organisation_id, email, roles) values ('00000000-0000-4000-8000-000000000001', 'jamie@northgate.example', '{officer}');
  raise exception 'FAIL: duplicate pending invitation';
exception when unique_violation then raise notice 'ok - one pending invitation per email'; end $$;
do $$ begin
  insert into public.invitations (organisation_id, email, roles) values ('00000000-0000-4000-8000-000000000001', 'boss@example.com', '{owner}');
  raise exception 'FAIL: admin invited an owner';
exception when insufficient_privilege then raise notice 'ok - only an owner can invite an owner'; end $$;
select pg_temp.as_user('user_morag');
select token as "TOK" from public.invitations \gset
select pg_temp.as_user('user_callum');
select pg_temp.ok((select count(*) from public.invitations) = 0, 'supervisors cannot see invitations');
select pg_temp.ok((select count(*) from public.invitations where token = :'TOK') = 0, 'supervisors cannot read invitation links');
reset role;
select set_config('request.jwt.claims', '', false);
select pg_temp.ok(public.accept_invitation(:'TOK', 'user_jamie', 'Jamie Lindsay', 'jamie@northgate.example') = 'northgate', 'invitation accepted when the person joins');
select pg_temp.ok(public.accept_invitation(:'TOK', 'user_jamie', 'Jamie Lindsay', 'jamie@northgate.example') is null, 'an invitation link works once');
select pg_temp.ok((select roles from public.memberships where user_id = 'user_jamie') = '{officer}', 'invited role applied');
select pg_temp.ok((select user_id from public.employees where id = '70000000-0000-4000-8000-000000000001') = 'user_jamie', 'employee record linked to the new sign-in');
select pg_temp.ok((select count(*) from public.site_assignments sa join public.memberships m on m.id = sa.membership_id where m.user_id = 'user_jamie') = 1, 'invited sites assigned');
select pg_temp.ok(public.accept_invitation('not-a-token', 'user_x', 'X', 'x@example.com') is null, 'unknown invitation link is refused');
select pg_temp.ok(public.create_organisation('user_new', 'Harbour Guard Ltd', 'New Owner', 'owner@harbour.example') = 'harbour-guard-ltd', 'new company gets a slug');
select pg_temp.ok(public.create_organisation('user_new2', 'Harbour Guard Ltd', 'Other Owner', 'o2@harbour.example') = 'harbour-guard-ltd-2', 'duplicate company names get a numbered slug');
select pg_temp.ok((select roles from public.memberships m join public.organisations o on o.id = m.organisation_id where o.slug = 'harbour-guard-ltd' and m.user_id = 'user_new') = '{owner}', 'the founder is the owner');
set role authenticated;
select pg_temp.as_user('user_morag');
do $$ begin perform public.accept_invitation('x', 'user_morag', 'x', 'x@example.com'); raise exception 'FAIL: user accepted an invitation directly';
exception when insufficient_privilege then raise notice 'ok - only the server can accept invitations'; end $$;
do $$ begin perform public.create_organisation('user_morag', 'Sneaky Ltd', 'x', 'x@example.com'); raise exception 'FAIL: user created an organisation directly';
exception when insufficient_privilege then raise notice 'ok - only the server can create organisations'; end $$;

-- ---------- live cursor and welfare escalation ----------
select pg_temp.as_user('user_aisha');
select pg_temp.ok(public.change_cursor(:'N') > 0, 'members get the change cursor');
select pg_temp.as_user('user_raven_admin');
select pg_temp.ok(public.change_cursor(:'N') = 0, 'non-members get nothing from the change cursor');
reset role;
insert into public.welfare_checks (organisation_id, site_id, officer_name, due_at) values
  (:'N', :'MSQ', 'Late officer', now() - interval '20 minutes'), (:'N', :'MSQ', 'Slightly late', now() - interval '7 minutes'), (:'N', :'MSQ', 'On time', now() + interval '10 minutes');
select pg_temp.ok(app_private.run_welfare_escalation() = 3, 'escalation job moved three statuses');
select pg_temp.ok((select string_agg(status, ',' order by due_at) from public.welfare_checks where officer_name in ('Late officer', 'Slightly late', 'On time')) = 'escalated,missed,due', 'missed after 5 minutes, escalated after 15');
set role authenticated;
select pg_temp.as_user('user_morag');
do $$ begin perform app_private.run_welfare_escalation(); raise exception 'FAIL: user ran the escalation job';
exception when insufficient_privilege then raise notice 'ok - only the scheduler runs welfare escalation'; end $$;
select pg_temp.ok(true, 'FEATURES PASSED');
