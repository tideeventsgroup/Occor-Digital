-- OCCUR 0001: tenancy, memberships, permissions, app access, audit core.
-- Auth is Better Auth. The app sets request.jwt.claims {sub: <user id>} on each transaction, so auth.jwt()->>'sub' is the Better Auth user id.
-- Every tenant row carries organisation_id; RLS is enabled and forced on every table.

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create schema if not exists app_private;
revoke all on schema app_private from public;

-- ---------- organisations and people ----------
create table public.organisations (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,40}$'),
  name text not null check (length(name) between 1 and 120),
  created_at timestamptz not null default now()
);

create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  user_id text not null,                       -- Better Auth user id
  display_name text not null default '',
  email text,
  membership_type text not null default 'staff' check (membership_type in ('staff','client')),
  status text not null default 'active' check (status in ('active','suspended','deactivated')),
  roles text[] not null default '{}',
  created_at timestamptz not null default now(),
  unique (organisation_id, user_id),
  unique (organisation_id, id)
);
create index on public.memberships (user_id);

create table public.sites (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  name text not null,
  code text,
  address text,
  created_at timestamptz not null default now(),
  unique (organisation_id, id)
);

create table public.site_assignments (
  organisation_id uuid not null,
  site_id uuid not null,
  membership_id uuid not null,
  primary key (organisation_id, site_id, membership_id),
  foreign key (organisation_id, site_id) references public.sites(organisation_id, id) on delete cascade,
  foreign key (organisation_id, membership_id) references public.memberships(organisation_id, id) on delete cascade
);

-- ---------- permissions (seeded from packages/permissions by `pnpm gen:sql`) ----------
create table public.permissions (key text primary key, label text not null);
create table public.role_permissions (
  role_key text not null,
  permission_key text not null references public.permissions(key) on delete cascade,
  scope text not null check (scope in ('org','site','own','case','client')),
  primary key (role_key, permission_key)
);

-- Who can open each application (Control Centre > App access). Absent row = module default.
create table public.app_access (
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  app_key text not null,
  role_key text not null,
  enabled boolean not null,
  updated_at timestamptz not null default now(),
  primary key (organisation_id, app_key, role_key)
);

-- ---------- helpers (security definer, fixed search_path, not exposed via the API) ----------
create or replace function app_private.uid() returns text
language sql stable as $$ select nullif(auth.jwt()->>'sub','') $$;

create or replace function app_private.is_member(org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships m
    where m.organisation_id = org and m.user_id = app_private.uid() and m.status = 'active'
  )
$$;

-- Scope-aware permission check. Mirrors can() in packages/permissions.
-- site: org-wide if p_site is null (list filtering is done per row), else requires an assignment.
create or replace function app_private.has_permission(org uuid, perm text, p_site uuid default null, p_author text default null)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.memberships m
    join public.role_permissions rp on rp.role_key = any (m.roles) and rp.permission_key = perm
    where m.organisation_id = org and m.user_id = app_private.uid() and m.status = 'active'
      and (
        rp.scope in ('org','client')
        or (rp.scope = 'site' and (p_site is null or exists (
              select 1 from public.site_assignments sa
              where sa.organisation_id = org and sa.membership_id = m.id and sa.site_id = p_site)))
        or (rp.scope = 'own' and (p_author is null or p_author = app_private.uid()))
      )
  )
$$;

revoke all on all functions in schema app_private from public;
grant usage on schema app_private to authenticated;
grant execute on all functions in schema app_private to authenticated;

-- ---------- audit (insert-only, hash-chained per organisation) ----------
create table public.audit_events (
  id bigint generated always as identity primary key,
  organisation_id uuid not null references public.organisations(id) on delete restrict,
  actor_user_id text,
  action text not null,
  record_type text,
  record_id text,
  detail jsonb not null default '{}',
  created_at timestamptz not null default now(),
  prev_hash text,
  hash text not null
);
create index on public.audit_events (organisation_id, id desc);

create or replace function app_private.audit(org uuid, p_action text, p_type text, p_id text, p_detail jsonb default '{}')
returns void language plpgsql security definer set search_path = '' as $$
declare prev text; h text;
begin
  perform pg_advisory_xact_lock(hashtextextended(org::text, 7));
  select a.hash into prev from public.audit_events a where a.organisation_id = org order by a.id desc limit 1;
  h := encode(extensions.digest(coalesce(prev,'') || org::text || p_action || coalesce(p_type,'') || coalesce(p_id,'')
        || coalesce(p_detail::text,'') || coalesce(app_private.uid(),''), 'sha256'), 'hex');
  insert into public.audit_events (organisation_id, actor_user_id, action, record_type, record_id, detail, prev_hash, hash)
  values (org, app_private.uid(), p_action, p_type, p_id, coalesce(p_detail,'{}'), prev, h);
end $$;

create or replace function app_private.block_change() returns trigger
language plpgsql as $$ begin raise exception '% rows cannot be changed or deleted', tg_table_name using errcode = '42501'; end $$;
create trigger audit_events_immutable before update or delete on public.audit_events
  for each row execute function app_private.block_change();

-- ---------- RLS ----------
alter table public.organisations enable row level security;  alter table public.organisations force row level security;
alter table public.memberships enable row level security;    alter table public.memberships force row level security;
alter table public.sites enable row level security;          alter table public.sites force row level security;
alter table public.site_assignments enable row level security; alter table public.site_assignments force row level security;
alter table public.permissions enable row level security;    alter table public.permissions force row level security;
alter table public.role_permissions enable row level security; alter table public.role_permissions force row level security;
alter table public.app_access enable row level security;     alter table public.app_access force row level security;
alter table public.audit_events enable row level security;   alter table public.audit_events force row level security;

create policy org_read on public.organisations for select to authenticated
  using ((select app_private.is_member(id)));

create policy own_membership_read on public.memberships for select to authenticated
  using (user_id = (select app_private.uid()) or (select app_private.has_permission(organisation_id, 'users.manage')));
create policy membership_manage on public.memberships for update to authenticated
  using ((select app_private.has_permission(organisation_id, 'users.manage')))
  with check ((select app_private.has_permission(organisation_id, 'users.manage')));

create policy sites_read on public.sites for select to authenticated
  using ((select app_private.has_permission(organisation_id, 'sites.read', id)));
create policy sites_write on public.sites for all to authenticated
  using ((select app_private.has_permission(organisation_id, 'sites.manage')))
  with check ((select app_private.has_permission(organisation_id, 'sites.manage')));

create policy assignments_read on public.site_assignments for select to authenticated
  using ((select app_private.is_member(organisation_id)));

create policy permissions_read on public.permissions for select to authenticated using (true);
create policy role_permissions_read on public.role_permissions for select to authenticated using (true);

create policy app_access_read on public.app_access for select to authenticated
  using ((select app_private.is_member(organisation_id)));
create policy app_access_write on public.app_access for all to authenticated
  using ((select app_private.has_permission(organisation_id, 'org.apps.manage')))
  with check ((select app_private.has_permission(organisation_id, 'org.apps.manage')));

create policy audit_read on public.audit_events for select to authenticated
  using ((select app_private.has_permission(organisation_id, 'audit.read')));
-- No insert/update/delete policies on audit_events: writes only through app_private.audit().

grant select on public.organisations, public.memberships, public.sites, public.site_assignments,
  public.permissions, public.role_permissions, public.app_access, public.audit_events to authenticated;
grant update on public.memberships to authenticated;
grant insert, update, delete on public.sites, public.app_access to authenticated;

create or replace function app_private.audit_app_access() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform app_private.audit(new.organisation_id, 'app_access.set', 'app', new.app_key,
    jsonb_build_object('role', new.role_key, 'enabled', new.enabled));
  return new;
end $$;
create trigger app_access_audit after insert or update on public.app_access
  for each row execute function app_private.audit_app_access();
