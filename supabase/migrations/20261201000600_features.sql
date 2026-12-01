-- OCCUR 0006: client portal, case-scoped investigators, file attachments (stored in Postgres), staff invitations,
-- live update cursor and welfare escalation. Hand-written; the module tables are in 0005 (generated).

-- ---------- client users belong to one client and only reach that client's sites ----------
alter table public.memberships add column client_id uuid;
alter table public.memberships add foreign key (organisation_id, client_id) references public.clients(organisation_id, id);

create or replace function app_private.has_permission(org uuid, perm text, p_site uuid default null, p_author text default null)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.memberships m
    join public.role_permissions rp on rp.role_key = any (m.roles) and rp.permission_key = perm
    where m.organisation_id = org and m.user_id = app_private.uid() and m.status = 'active'
      and (
        rp.scope = 'org'
        or (rp.scope = 'client' and m.client_id is not null and (p_site is null or exists (
              select 1 from public.sites s where s.organisation_id = org and s.id = p_site and s.client_id = m.client_id)))
        or (rp.scope = 'site' and (p_site is null or exists (
              select 1 from public.site_assignments sa
              where sa.organisation_id = org and sa.membership_id = m.id and sa.site_id = p_site)))
        or (rp.scope = 'own' and (p_author is null or p_author = app_private.uid()))
      )
  )
$$;

-- Holds a permission at any scope (visibility of the record itself is checked separately).
create or replace function app_private.holds_permission(org uuid, perm text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.memberships m join public.role_permissions rp on rp.role_key = any (m.roles) and rp.permission_key = perm
    where m.organisation_id = org and m.user_id = app_private.uid() and m.status = 'active')
$$;

-- People who assign cases can see who is in the organisation, to pick investigators.
create policy memberships_case_assigners on public.memberships for select to authenticated
  using ((select app_private.has_permission(organisation_id, 'cases.assign')));

-- ---------- attachments ----------
-- Runs as the caller, so the record's own row-level security decides visibility.
create or replace function app_private.can_see_record(p_entity text, p_id uuid) returns boolean
language plpgsql stable security invoker set search_path = '' as $$
declare r boolean;
begin
  if app_private.entity_perm(p_entity, 'read') is null then return false; end if;
  execute format('select exists (select 1 from public.%I where id = $1)', p_entity) into r using p_id;
  return r;
end $$;

create table public.attachments (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  entity text not null,
  record_id uuid not null,
  file_name text not null check (length(file_name) between 1 and 200),
  content_type text not null,
  size_bytes integer not null check (size_bytes > 0 and size_bytes <= 4194304),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  storage_path text not null unique,
  content bytea not null,          -- file bytes live in Postgres (4 MB cap), so access follows the same row-level security
  scan_status text not null default 'pending' check (scan_status in ('pending', 'clean', 'blocked')),
  scanner text,
  uploaded_by text not null default 'system',
  uploaded_by_name text,
  created_at timestamptz not null default now(),
  unique (organisation_id, id)
);
create index on public.attachments (organisation_id, entity, record_id);

create or replace function app_private.attachment_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not app_private.entity_has_files(new.entity) then raise exception 'files cannot be attached to %', new.entity using errcode = '22023'; end if;
  new.id := coalesce(new.id, gen_random_uuid());
  new.scan_status := 'pending';  -- only the server (service role) marks a file clean after scanning
  new.scanner := null;
  new.uploaded_by := coalesce(app_private.uid(), 'system');
  new.created_at := now();
  new.storage_path := new.organisation_id || '/' || new.entity || '/' || new.record_id || '/' || new.id;
  return new;
end $$;
create trigger attachments_before_insert before insert on public.attachments for each row execute function app_private.attachment_before_insert();

create or replace function app_private.attachment_audit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform app_private.audit(new.organisation_id,
    case when tg_op = 'INSERT' then 'attachments.uploaded' else 'attachments.scanned' end, new.entity, new.record_id::text,
    jsonb_build_object('attachment_id', new.id, 'file_name', new.file_name, 'sha256', new.sha256, 'scan_status', new.scan_status));
  return null;
end $$;
create trigger attachments_audit after insert or update on public.attachments for each row execute function app_private.attachment_audit();

alter table public.attachments enable row level security; alter table public.attachments force row level security;
create policy attachments_read on public.attachments for select to authenticated
  using (app_private.is_member(organisation_id) and app_private.can_see_record(entity, record_id));
create policy attachments_insert on public.attachments for insert to authenticated
  with check (app_private.is_member(organisation_id) and app_private.can_see_record(entity, record_id)
    and (app_private.holds_permission(organisation_id, app_private.entity_perm(entity, 'create'))
      or app_private.holds_permission(organisation_id, app_private.entity_perm(entity, 'manage'))));
grant select, insert on public.attachments to authenticated;  -- no update or delete: files are evidence

-- Evidence access log: every download is written to the audit trail.
create or replace function public.log_attachment_download(p_id uuid) returns void
language plpgsql security invoker set search_path = '' as $$
declare a record;
begin
  select organisation_id, entity, record_id, file_name into a from public.attachments where id = p_id and scan_status = 'clean';
  if a is null then raise exception 'not found' using errcode = 'P0002'; end if;
  perform app_private.audit(a.organisation_id, 'attachments.downloaded', a.entity, a.record_id::text, jsonb_build_object('attachment_id', p_id, 'file_name', a.file_name));
end $$;
revoke all on function public.log_attachment_download(uuid) from public;
grant execute on function public.log_attachment_download(uuid) to authenticated;

-- ---------- staff invitations ----------
create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  email text not null check (email ~ '^[^@[:space:]]+@[^@[:space:]]+$' and length(email) <= 320),
  roles text[] not null check (cardinality(roles) between 1 and 4
    and roles <@ array['owner','company_admin','operations_manager','supervisor','investigator','officer','client_admin','client_user']),
  site_ids uuid[] not null default '{}',
  client_id uuid,
  employee_id uuid,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'revoked')),
  token text not null unique default encode(extensions.gen_random_bytes(18), 'hex'),
  invited_by text not null default 'system',
  invited_by_name text,
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  accepted_user_id text,
  unique (organisation_id, id),
  foreign key (organisation_id, client_id) references public.clients(organisation_id, id),
  foreign key (organisation_id, employee_id) references public.employees(organisation_id, id)
);
create unique index invitations_one_pending on public.invitations (organisation_id, lower(email)) where status = 'pending';

create or replace function app_private.invitation_before() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.invited_by := coalesce(app_private.uid(), 'system'); new.created_at := now(); new.status := 'pending';
    new.email := lower(trim(new.email));
    -- only an owner can invite another owner
    if 'owner' = any (new.roles) and app_private.uid() is not null and not exists (
      select 1 from public.memberships m where m.organisation_id = new.organisation_id and m.user_id = app_private.uid() and 'owner' = any (m.roles)) then
      raise exception 'only an owner can invite an owner' using errcode = '42501';
    end if;
  elsif new.organisation_id <> old.organisation_id or new.email <> old.email or new.invited_by <> old.invited_by then
    raise exception 'invitation details cannot be changed' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger invitations_before before insert or update on public.invitations for each row execute function app_private.invitation_before();
create or replace function app_private.invitation_audit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform app_private.audit(new.organisation_id, 'invitations.' || case when tg_op = 'INSERT' then 'sent' else new.status end, 'invitations', new.id::text,
    jsonb_build_object('email', new.email, 'roles', new.roles));
  return null;
end $$;
create trigger invitations_audit after insert or update on public.invitations for each row execute function app_private.invitation_audit();

alter table public.invitations enable row level security; alter table public.invitations force row level security;
create policy invitations_admin on public.invitations for all to authenticated
  using ((select app_private.has_permission(organisation_id, 'users.manage')))
  with check ((select app_private.has_permission(organisation_id, 'users.manage')));
grant select, insert, update on public.invitations to authenticated;

-- Server only (the app's privileged connection, never an end user). Called after the invited person has an account:
-- creates their membership with the invited roles, sites and client, and links their employee record.
create or replace function public.accept_invitation(p_token text, p_user text, p_name text, p_email text) returns text
language plpgsql security definer set search_path = '' as $$
declare inv public.invitations; mid uuid; v_slug text;
begin
  select * into inv from public.invitations i where i.token = p_token and i.status = 'pending';
  if inv.id is null or inv.email <> lower(trim(p_email)) then return null; end if;
  insert into public.memberships (organisation_id, user_id, display_name, email, roles, client_id, membership_type)
  values (inv.organisation_id, p_user, coalesce(nullif(trim(p_name), ''), inv.email), inv.email, inv.roles, inv.client_id,
    case when inv.roles <@ array['client_admin','client_user'] then 'client' else 'staff' end)
  on conflict (organisation_id, user_id) do update set roles = excluded.roles, client_id = excluded.client_id, membership_type = excluded.membership_type, status = 'active'
  returning id into mid;
  insert into public.site_assignments (organisation_id, site_id, membership_id)
    select inv.organisation_id, s, mid from unnest(inv.site_ids) s on conflict do nothing;
  if inv.employee_id is not null then
    update public.employees set user_id = p_user where organisation_id = inv.organisation_id and id = inv.employee_id;
  end if;
  update public.invitations set status = 'accepted', accepted_at = now(), accepted_user_id = p_user where id = inv.id;
  select o.slug into v_slug from public.organisations o where o.id = inv.organisation_id;
  return v_slug;
end $$;
revoke all on function public.accept_invitation(text, text, text, text) from public, anon, authenticated;

-- Server only: a new security company signs up and becomes the owner of a new organisation.
create or replace function public.create_organisation(p_user text, p_name text, p_display_name text, p_email text) returns text
language plpgsql security definer set search_path = '' as $$
declare base text; v_slug text; n int := 1; org uuid;
begin
  if length(trim(coalesce(p_name, ''))) < 2 then raise exception 'company name is required' using errcode = '22023'; end if;
  base := regexp_replace(lower(trim(p_name)), '[^a-z0-9]+', '-', 'g');
  base := trim(both '-' from base);
  if length(base) < 2 then base := 'company'; end if;
  base := left(base, 36); v_slug := base;
  while exists (select 1 from public.organisations o where o.slug = v_slug) loop n := n + 1; v_slug := base || '-' || n; end loop;
  insert into public.organisations (slug, name) values (v_slug, left(trim(p_name), 120)) returning id into org;
  insert into public.memberships (organisation_id, user_id, display_name, email, roles)
    values (org, p_user, coalesce(nullif(trim(p_display_name), ''), p_email), lower(p_email), '{owner}');
  perform app_private.audit(org, 'organisations.created', 'organisations', org::text, '{}');
  return v_slug;
end $$;
revoke all on function public.create_organisation(text, text, text, text) from public, anon, authenticated;

-- ---------- live updates: a cheap "has anything changed?" number for open screens ----------
create or replace function public.change_cursor(org uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select case when app_private.is_member(org) then coalesce((select max(id) from public.audit_events where organisation_id = org), 0) else 0 end
$$;
revoke all on function public.change_cursor(uuid) from public;
grant execute on function public.change_cursor(uuid) to authenticated;

-- ---------- welfare escalation (same rule as packages/ops/src/welfare.ts) ----------
create or replace function app_private.run_welfare_escalation() returns integer
language plpgsql security definer set search_path = '' as $$
declare n1 int; n2 int;
begin
  update public.welfare_checks set status = 'missed'
   where status = 'due' and answered_at is null and archived = false and due_at < now() - interval '5 minutes';
  get diagnostics n1 = row_count;
  update public.welfare_checks set status = 'escalated'
   where status = 'missed' and answered_at is null and archived = false and due_at < now() - interval '15 minutes';
  get diagnostics n2 = row_count;
  return n1 + n2;
end $$;
revoke all on function app_private.run_welfare_escalation() from public, authenticated;

-- Every minute on Supabase (pg_cron). Skipped where pg_cron is not installed, e.g. local tests.
do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('occur-welfare-escalation', '* * * * *', 'select app_private.run_welfare_escalation()');
  end if;
exception when others then raise notice 'pg_cron not scheduled: %', sqlerrm;
end $$;

-- ---------- client portal: a client-safe view, never the officer's full report ----------
create or replace function public.client_portal(org uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare cid uuid; sites uuid[];
begin
  if not app_private.has_permission(org, 'client.portal.read') then raise exception 'not found' using errcode = 'P0002'; end if;
  select m.client_id into cid from public.memberships m where m.organisation_id = org and m.user_id = app_private.uid() and m.status = 'active';
  if cid is null then raise exception 'not found' using errcode = 'P0002'; end if;
  select coalesce(array_agg(s.id), '{}') into sites from public.sites s where s.organisation_id = org and s.client_id = cid and not s.archived;
  return jsonb_build_object(
    'client', (select jsonb_build_object('id', c.id, 'name', c.name) from public.clients c where c.organisation_id = org and c.id = cid),
    'sites', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'address', s.address) order by s.name)
      from public.sites s where s.id = any (sites)), '[]'),
    'incidents', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'reference', i.reference, 'site_id', i.site_id, 'category', i.category,
        'severity', i.severity, 'occurred_at', i.occurred_at, 'status', i.status, 'summary', i.client_summary) order by i.occurred_at desc)
      from public.incidents i where i.organisation_id = org and i.site_id = any (sites) and not i.archived and i.occurred_at > now() - interval '90 days'), '[]'),
    'enquiries', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'reference', e.reference, 'subject', e.subject, 'body', e.body,
        'answer', e.answer, 'status', e.status, 'created_at', e.created_at) order by e.created_at desc)
      from public.enquiries e where e.organisation_id = org and e.client_id = cid and not e.archived), '[]'),
    'stats', jsonb_build_object(
      'hours_30d', coalesce((select round(sum(extract(epoch from (t.clock_out - t.clock_in)) / 3600 - coalesce(t.break_minutes, 0) / 60.0)::numeric, 2)
        from public.time_entries t where t.organisation_id = org and t.site_id = any (sites) and t.status = 'approved' and t.clock_in > now() - interval '30 days'), 0),
      'patrols_30d', (select count(*) from public.patrol_tours p where p.organisation_id = org and p.site_id = any (sites) and p.status = 'completed' and p.started_at > now() - interval '30 days'),
      'incidents_30d', (select count(*) from public.incidents i where i.organisation_id = org and i.site_id = any (sites) and i.occurred_at > now() - interval '30 days'))
  );
end $$;

create or replace function public.client_raise_enquiry(org uuid, p_subject text, p_body text) returns text
language plpgsql security definer set search_path = '' as $$
declare cid uuid; ref text;
begin
  if not app_private.has_permission(org, 'client.portal.enquire') then raise exception 'not found' using errcode = 'P0002'; end if;
  select m.client_id into cid from public.memberships m where m.organisation_id = org and m.user_id = app_private.uid() and m.status = 'active';
  if cid is null then raise exception 'not found' using errcode = 'P0002'; end if;
  if length(trim(coalesce(p_subject, ''))) = 0 or length(trim(coalesce(p_body, ''))) = 0 then raise exception 'subject and details are required' using errcode = '22023'; end if;
  insert into public.enquiries (organisation_id, client_id, subject, body) values (org, cid, left(trim(p_subject), 500), left(trim(p_body), 20000))
  returning reference into ref;
  return ref;
end $$;
revoke all on function public.client_portal(uuid), public.client_raise_enquiry(uuid, text, text) from public;
grant execute on function public.client_portal(uuid), public.client_raise_enquiry(uuid, text, text) to authenticated;

grant execute on all functions in schema app_private to authenticated;
revoke all on function app_private.run_welfare_escalation() from authenticated;
