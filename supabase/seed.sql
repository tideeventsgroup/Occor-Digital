-- Synthetic data only. Two organisations to prove isolation; names match the prototype.
insert into public.organisations (id, clerk_org_id, slug, name) values
  ('00000000-0000-4000-8000-000000000001', 'org_demo_northgate', 'northgate', 'Northgate Security'),
  ('00000000-0000-4000-8000-000000000002', 'org_demo_raven', 'raven', 'Raven Security');

insert into public.memberships (id, organisation_id, user_id, display_name, email, roles) values
  ('10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', 'user_morag', 'Morag Fraser', 'morag@northgate.example', '{company_admin}'),
  ('10000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000001', 'user_callum', 'Callum Reid', 'callum@northgate.example', '{supervisor}'),
  ('10000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000001', 'user_aisha', 'Aisha Khan', 'aisha@northgate.example', '{officer}'),
  ('10000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000002', 'user_raven_admin', 'Dana Price', 'dana@raven.example', '{company_admin}');

insert into public.sites (id, organisation_id, name, code) values
  ('20000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', 'Merchant Square Retail', 'MSQ'),
  ('20000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000001', 'Harbour Point Offices', 'HPO'),
  ('20000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000002', 'Raven HQ', 'RHQ');

insert into public.site_assignments (organisation_id, site_id, membership_id) values
  ('00000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002'),
  ('00000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000003');

insert into public.occurrence_books (id, organisation_id, site_id, name) values
  ('30000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'Main entrance book'),
  ('30000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000002', 'Main reception book'),
  ('30000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000003', 'Gatehouse book');

insert into public.org_branding (organisation_id, published, version) values
  ('00000000-0000-4000-8000-000000000001', '{"displayName":"Northgate Security"}', 1),
  ('00000000-0000-4000-8000-000000000002', '{"displayName":"Raven Security","colours":{"primary":"#2B0B3F","secondary":"#8E2FB5","accent":"#C77DFF"}}', 1);
