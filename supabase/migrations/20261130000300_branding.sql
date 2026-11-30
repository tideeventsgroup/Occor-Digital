-- OCCUR 0003: per-organisation white-label branding with draft, publish and history.
-- Every member reads their own organisation's published branding; only org.branding.manage
-- holders see or change the draft. Nobody can read another organisation's branding.

create table public.org_branding (
  organisation_id uuid primary key references public.organisations(id) on delete cascade,
  published jsonb not null default '{}',
  draft jsonb,
  version int not null default 0,
  published_at timestamptz,
  published_by text,
  updated_at timestamptz not null default now()
);

create table public.org_branding_history (
  id bigint generated always as identity primary key,
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  version int not null,
  config jsonb not null,
  published_by text,
  published_at timestamptz not null default now(),
  unique (organisation_id, version)
);

alter table public.org_branding enable row level security;          alter table public.org_branding force row level security;
alter table public.org_branding_history enable row level security;  alter table public.org_branding_history force row level security;

-- Members read published branding through this function (draft stays private to admins).
create or replace function public.current_branding(org uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select b.published from public.org_branding b
  where b.organisation_id = org and app_private.is_member(org)
$$;

create policy branding_admin_read on public.org_branding for select to authenticated
  using ((select app_private.has_permission(organisation_id, 'org.branding.manage')));
create policy branding_history_read on public.org_branding_history for select to authenticated
  using ((select app_private.has_permission(organisation_id, 'org.branding.manage')));

grant select on public.org_branding, public.org_branding_history to authenticated;
grant execute on function public.current_branding(uuid) to authenticated;

create or replace function public.save_branding_draft(org uuid, cfg jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not app_private.has_permission(org, 'org.branding.manage') then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if pg_column_size(cfg) > 400000 then raise exception 'branding too large' using errcode = '22023'; end if;
  insert into public.org_branding (organisation_id, draft) values (org, cfg)
  on conflict (organisation_id) do update set draft = excluded.draft, updated_at = now();
  perform app_private.audit(org, 'branding.draft_saved', 'branding', org::text, '{}');
end $$;

create or replace function public.publish_branding(org uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare v int; d jsonb;
begin
  if not app_private.has_permission(org, 'org.branding.manage') then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select draft into d from public.org_branding where organisation_id = org for update;
  if d is null then raise exception 'no draft to publish' using errcode = '22023'; end if;
  update public.org_branding set published = d, draft = null, version = version + 1,
    published_at = now(), published_by = app_private.uid(), updated_at = now()
  where organisation_id = org returning version into v;
  insert into public.org_branding_history (organisation_id, version, config, published_by) values (org, v, d, app_private.uid());
  perform app_private.audit(org, 'branding.published', 'branding', org::text, jsonb_build_object('version', v));
  return v;
end $$;

create or replace function public.restore_branding(org uuid, p_version int) returns void
language plpgsql security definer set search_path = '' as $$
declare c jsonb;
begin
  if not app_private.has_permission(org, 'org.branding.manage') then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select config into c from public.org_branding_history where organisation_id = org and version = p_version;
  if c is null then raise exception 'version not found' using errcode = 'P0002'; end if;
  perform public.save_branding_draft(org, c);
end $$;

revoke execute on function public.save_branding_draft(uuid, jsonb), public.publish_branding(uuid), public.restore_branding(uuid, int) from public;
grant execute on function public.save_branding_draft(uuid, jsonb), public.publish_branding(uuid), public.restore_branding(uuid, int) to authenticated;
