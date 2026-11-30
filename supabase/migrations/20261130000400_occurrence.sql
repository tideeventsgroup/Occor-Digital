-- OCCUR 0004: the digital occurrence book.
-- Submitted entries are never edited or deleted by anyone (including the service role).
-- Corrections are append-only amendments. Entries are numbered gaplessly per book and hash-chained.

create table public.occurrence_books (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  site_id uuid not null,
  name text not null,
  next_entry_no int not null default 1,
  last_chain_hash text,
  created_at timestamptz not null default now(),
  unique (organisation_id, id),
  foreign key (organisation_id, site_id) references public.sites(organisation_id, id)
);

create table public.occurrence_entries (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null,
  book_id uuid not null,
  site_id uuid not null,
  entry_no int not null,
  category text not null check (category in ('patrol','visitor','alarm','fire_safety','handover','incident','maintenance','other')),
  body text not null check (length(body) between 1 and 8000),
  occurred_at timestamptz not null,
  recorded_at timestamptz not null default now(),
  author_user_id text not null,
  author_name text not null,
  content_hash text not null,
  chain_hash text not null,
  unique (organisation_id, id),
  unique (book_id, entry_no),
  foreign key (organisation_id, book_id) references public.occurrence_books(organisation_id, id),
  foreign key (organisation_id, site_id) references public.sites(organisation_id, id)
);
create index on public.occurrence_entries (organisation_id, book_id, entry_no desc);

create table public.occurrence_entry_amendments (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null,
  entry_id uuid not null,
  reason text not null check (length(reason) between 3 and 500),
  body text not null check (length(body) between 1 and 8000),
  author_user_id text not null,
  author_name text not null,
  created_at timestamptz not null default now(),
  hash text not null,
  foreign key (organisation_id, entry_id) references public.occurrence_entries(organisation_id, id)
);

create table public.occurrence_entry_reviews (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null,
  entry_id uuid not null,
  reviewer_user_id text not null,
  reviewer_name text not null,
  comment text check (length(comment) <= 2000),
  created_at timestamptz not null default now(),
  foreign key (organisation_id, entry_id) references public.occurrence_entries(organisation_id, id)
);

-- Immutability: content can never change; only the sanctioned RPC moves next_entry_no/last_chain_hash.
create trigger occurrence_entries_immutable before update or delete on public.occurrence_entries
  for each row execute function app_private.block_change();
create trigger occurrence_amendments_immutable before update or delete on public.occurrence_entry_amendments
  for each row execute function app_private.block_change();
create trigger occurrence_reviews_immutable before update or delete on public.occurrence_entry_reviews
  for each row execute function app_private.block_change();

alter table public.occurrence_books enable row level security;            alter table public.occurrence_books force row level security;
alter table public.occurrence_entries enable row level security;          alter table public.occurrence_entries force row level security;
alter table public.occurrence_entry_amendments enable row level security; alter table public.occurrence_entry_amendments force row level security;
alter table public.occurrence_entry_reviews enable row level security;    alter table public.occurrence_entry_reviews force row level security;

create policy books_read on public.occurrence_books for select to authenticated
  using ((select app_private.has_permission(organisation_id, 'occurrence.read', site_id)));
create policy entries_read on public.occurrence_entries for select to authenticated
  using ((select app_private.has_permission(organisation_id, 'occurrence.read', site_id)));
create policy amendments_read on public.occurrence_entry_amendments for select to authenticated
  using (exists (select 1 from public.occurrence_entries e where e.id = entry_id
         and (select app_private.has_permission(e.organisation_id, 'occurrence.read', e.site_id))));
create policy reviews_read on public.occurrence_entry_reviews for select to authenticated
  using (exists (select 1 from public.occurrence_entries e where e.id = entry_id
         and (select app_private.has_permission(e.organisation_id, 'occurrence.read', e.site_id))));
-- No direct insert/update/delete for any client role: writes go through the RPCs below.
grant select on public.occurrence_books, public.occurrence_entries, public.occurrence_entry_amendments, public.occurrence_entry_reviews to authenticated;

create or replace function app_private.member_name(org uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(nullif(m.display_name,''), 'Unknown') from public.memberships m
  where m.organisation_id = org and m.user_id = app_private.uid()
$$;

create or replace function public.submit_occurrence_entry(p_book uuid, p_category text, p_body text, p_occurred_at timestamptz)
returns public.occurrence_entries
language plpgsql security definer set search_path = '' as $$
declare b public.occurrence_books; e public.occurrence_entries; ch text; chain text;
begin
  select * into b from public.occurrence_books where id = p_book for update;
  if not found or not app_private.has_permission(b.organisation_id, 'occurrence.entry.create', b.site_id) then
    raise exception 'not found' using errcode = 'P0002';  -- same error as missing, so existence never leaks
  end if;
  if p_occurred_at > now() + interval '5 minutes' then
    raise exception 'occurred_at cannot be in the future' using errcode = '22023';
  end if;
  ch := encode(extensions.digest(concat_ws('|', b.id, b.next_entry_no, p_category, p_body, p_occurred_at, app_private.uid()), 'sha256'), 'hex');
  chain := encode(extensions.digest(coalesce(b.last_chain_hash,'') || ch, 'sha256'), 'hex');
  insert into public.occurrence_entries (organisation_id, book_id, site_id, entry_no, category, body, occurred_at,
      author_user_id, author_name, content_hash, chain_hash)
    values (b.organisation_id, b.id, b.site_id, b.next_entry_no, p_category, p_body, p_occurred_at,
      app_private.uid(), app_private.member_name(b.organisation_id), ch, chain)
    returning * into e;
  update public.occurrence_books set next_entry_no = next_entry_no + 1, last_chain_hash = chain where id = b.id;
  perform app_private.audit(b.organisation_id, 'occurrence.entry.submitted', 'occurrence_entry', e.id::text,
    jsonb_build_object('book', b.id, 'entry_no', e.entry_no));
  return e;
end $$;

create or replace function public.amend_occurrence_entry(p_entry uuid, p_reason text, p_body text)
returns public.occurrence_entry_amendments
language plpgsql security definer set search_path = '' as $$
declare e public.occurrence_entries; a public.occurrence_entry_amendments;
begin
  select * into e from public.occurrence_entries where id = p_entry;
  if not found or not app_private.has_permission(e.organisation_id, 'occurrence.entry.amend', e.site_id, e.author_user_id) then
    raise exception 'not found' using errcode = 'P0002';
  end if;
  insert into public.occurrence_entry_amendments (organisation_id, entry_id, reason, body, author_user_id, author_name, hash)
    values (e.organisation_id, e.id, p_reason, p_body, app_private.uid(), app_private.member_name(e.organisation_id),
      encode(extensions.digest(concat_ws('|', e.chain_hash, p_reason, p_body, app_private.uid(), now()), 'sha256'), 'hex'))
    returning * into a;
  perform app_private.audit(e.organisation_id, 'occurrence.entry.amended', 'occurrence_entry', e.id::text, jsonb_build_object('amendment', a.id));
  return a;
end $$;

create or replace function public.review_occurrence_entry(p_entry uuid, p_comment text default null)
returns public.occurrence_entry_reviews
language plpgsql security definer set search_path = '' as $$
declare e public.occurrence_entries; r public.occurrence_entry_reviews;
begin
  select * into e from public.occurrence_entries where id = p_entry;
  if not found or not app_private.has_permission(e.organisation_id, 'occurrence.entry.review', e.site_id) then
    raise exception 'not found' using errcode = 'P0002';
  end if;
  insert into public.occurrence_entry_reviews (organisation_id, entry_id, reviewer_user_id, reviewer_name, comment)
    values (e.organisation_id, e.id, app_private.uid(), app_private.member_name(e.organisation_id), nullif(trim(p_comment), ''))
    returning * into r;
  perform app_private.audit(e.organisation_id, 'occurrence.entry.reviewed', 'occurrence_entry', e.id::text, '{}');
  return r;
end $$;

-- Verifies a book's hash chain end to end (used by the nightly job and the "Verify" button).
create or replace function public.verify_occurrence_chain(p_book uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare r record; prev text := ''; b public.occurrence_books;
begin
  select * into b from public.occurrence_books where id = p_book;
  if not found or not app_private.has_permission(b.organisation_id, 'occurrence.read', b.site_id) then
    raise exception 'not found' using errcode = 'P0002';
  end if;
  for r in select chain_hash, content_hash from public.occurrence_entries where book_id = p_book order by entry_no loop
    if r.chain_hash <> encode(extensions.digest(prev || r.content_hash, 'sha256'), 'hex') then return false; end if;
    prev := r.chain_hash;
  end loop;
  return true;
end $$;

revoke execute on function public.submit_occurrence_entry(uuid, text, text, timestamptz), public.amend_occurrence_entry(uuid, text, text),
  public.review_occurrence_entry(uuid, text), public.verify_occurrence_chain(uuid) from public;
grant execute on function public.submit_occurrence_entry(uuid, text, text, timestamptz), public.amend_occurrence_entry(uuid, text, text),
  public.review_occurrence_entry(uuid, text), public.verify_occurrence_chain(uuid) to authenticated;
