begin;
create table public.blog_editors (
 id uuid primary key references auth.users(id) on delete restrict,
 email text not null unique, full_name text not null check(length(full_name) between 1 and 120),
 public_slug text not null unique check(public_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
 bio text not null default '', qualifications text not null default '', public_url text not null default '',
 photo_asset_id uuid, is_active boolean not null default true, created_at timestamptz not null default now()
);
create table public.journal_posts (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references auth.users(id),
 draft jsonb not null, revision integer not null default 1, published_revision integer,
 published_slug text unique, published_version_id uuid, status text not null default 'draft' check(status in('draft','published','archived')),
 first_published_at timestamptz, published_modified_at timestamptz,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index journal_owner_updated on public.journal_posts(owner_id,updated_at desc);
create table public.journal_versions (
 id uuid primary key default gen_random_uuid(),post_id uuid not null references public.journal_posts(id),
 revision integer not null, payload jsonb not null, action text not null check(action in('draft','publish','restore')),
 created_by uuid not null references auth.users(id), created_at timestamptz not null default now(), unique(post_id,revision)
);
alter table public.journal_posts add constraint journal_published_version_fk foreign key(published_version_id) references public.journal_versions(id);
create table public.journal_slug_aliases (slug text primary key,post_id uuid not null references public.journal_posts(id));
create table public.journal_legacy_routes (slug text primary key,post_id uuid unique references public.journal_posts(id), managed boolean not null default false);
insert into public.journal_legacy_routes(slug) values('what-actually-happens-in-cbt'),('exam-stress-and-sleep'),('ocd-is-more-than-being-tidy'),('pcos-and-mood'),('why-same-argument'),('writing-case-history');
create table public.journal_assets (
 id uuid primary key default gen_random_uuid(),owner_id uuid not null references auth.users(id),storage_path text not null unique,
 width integer not null,height integer not null,created_at timestamptz not null default now()
);
alter table public.blog_editors add constraint blog_editor_photo_fk foreign key(photo_asset_id) references public.journal_assets(id);
create table public.journal_version_assets(version_id uuid not null references public.journal_versions(id),asset_id uuid not null references public.journal_assets(id),primary key(version_id,asset_id));
create index journal_asset_versions on public.journal_version_assets(asset_id,version_id);
do $$declare t text;begin
 foreach t in array array['blog_editors','journal_posts','journal_versions','journal_slug_aliases','journal_legacy_routes','journal_assets','journal_version_assets'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated',t);
  execute format('grant select,insert,update,delete on public.%I to service_role',t);
 end loop;
end $$;
revoke update,delete on public.journal_versions from service_role;

-- Trusted server passes the verified actor. No client JWT can execute these functions directly.
create function public.journal_mutate(p_post uuid,p_actor uuid,p_expected integer,p_action text,p_payload jsonb default null,p_assets uuid[] default '{}')
returns public.journal_posts language plpgsql security invoker set search_path='' as $$
declare b public.journal_posts; v uuid; article_slug text; is_administrator boolean;begin
 select exists(select 1 from public.profiles where id=p_actor and role='admin') into is_administrator;
 if not is_administrator and not exists(select 1 from public.blog_editors where id=p_actor and is_active) then raise exception 'Editorial access required' using errcode='42501';end if;
 select * into b from public.journal_posts where id=p_post for update;
 if not found or (b.owner_id<>p_actor and not is_administrator) then raise exception 'Article unavailable' using errcode='42501';end if;
 if b.revision<>p_expected then raise exception 'The draft changed in another session' using errcode='40001';end if;
 if p_action in('save','restore') then
  if p_payload is null or jsonb_typeof(p_payload)<>'object' then raise exception 'Invalid article';end if;
  update public.journal_posts set draft=p_payload,revision=revision+1,status=case when p_action='restore' and status='archived' then 'draft' else status end,updated_at=now() where id=b.id returning * into b;
  insert into public.journal_versions(post_id,revision,payload,action,created_by) values(b.id,b.revision,b.draft,case when p_action='restore' then 'restore' else 'draft' end,p_actor);
 elsif p_action='publish' then
  if p_payload is null or p_payload is distinct from b.draft then raise exception 'Save the draft before publishing';end if;
  article_slug=b.draft->>'slug';
  if article_slug is null or article_slug!~'^[a-z0-9]+(-[a-z0-9]+)*$' or length(article_slug)>100 or article_slug in('authors','feed','preview','rss.xml') then raise exception 'Invalid article address';end if;
  -- One advisory lock serializes URL claims across posts without preventing unrelated draft saves.
  perform pg_advisory_xact_lock(730721004);
  if exists(select 1 from public.journal_posts where published_slug=article_slug and id<>b.id) or exists(select 1 from public.journal_slug_aliases where journal_slug_aliases.slug=article_slug and post_id<>b.id)
   or exists(select 1 from public.journal_legacy_routes where journal_legacy_routes.slug=article_slug and (post_id is null or post_id<>b.id)) then raise exception 'This article address is already in use' using errcode='23505';end if;
  if exists(select 1 from unnest(p_assets) a where not exists(select 1 from public.journal_assets where id=a and (owner_id=b.owner_id or is_administrator))) then raise exception 'Image unavailable' using errcode='42501';end if;
  update public.journal_posts set revision=revision+1 where id=b.id returning * into b;
  insert into public.journal_versions(post_id,revision,payload,action,created_by) values(b.id,b.revision,b.draft,'publish',p_actor) returning id into v;
  insert into public.journal_version_assets(version_id,asset_id) select v,x from unnest(p_assets) x on conflict do nothing;
  if b.published_slug is not null and b.published_slug<>article_slug then insert into public.journal_slug_aliases(slug,post_id) values(b.published_slug,b.id) on conflict do nothing;end if;
  delete from public.journal_slug_aliases where journal_slug_aliases.slug=article_slug and post_id=b.id;
  update public.journal_posts set status='published',published_slug=article_slug,published_version_id=v,published_revision=b.revision,first_published_at=coalesce(first_published_at,now()),published_modified_at=now(),updated_at=now() where id=b.id returning * into b;
  update public.journal_legacy_routes set managed=true where post_id=b.id;
 elsif p_action='unpublish' then
  update public.journal_posts set status='draft',revision=revision+1,updated_at=now() where id=b.id returning * into b;
  update public.journal_legacy_routes set managed=true where post_id=b.id;
 elsif p_action='archive' then
  if b.status='published' then raise exception 'Unpublish the article before archiving it';end if;
  update public.journal_posts set status='archived',revision=revision+1,updated_at=now() where id=b.id returning * into b;
 else raise exception 'Invalid editorial action';end if;
 return b;
end $$;
revoke all on function public.journal_mutate(uuid,uuid,integer,text,jsonb,uuid[]) from public,anon,authenticated;
grant execute on function public.journal_mutate(uuid,uuid,integer,text,jsonb,uuid[]) to service_role;
-- Import original articles as private drafts. The original page remains live until first publication.
create function public.journal_import_legacy(p_actor uuid,p_slug text,p_payload jsonb)
returns uuid language plpgsql security invoker set search_path='' as $$
declare existing uuid;result uuid;begin
 if not exists(select 1 from public.profiles where id=p_actor and role='admin') then raise exception 'Administrator required' using errcode='42501';end if;
 select post_id into existing from public.journal_legacy_routes where slug=p_slug for update;
 if not found then raise exception 'Unknown original article';end if;
 if existing is not null then return existing;end if;
 if jsonb_typeof(p_payload)<>'object' or (p_payload->>'slug') is distinct from p_slug then raise exception 'Invalid original draft';end if;
 insert into public.journal_posts(owner_id,draft) values(p_actor,p_payload) returning id into result;
 insert into public.journal_versions(post_id,revision,payload,action,created_by) values(result,1,p_payload,'draft',p_actor);
 update public.journal_legacy_routes set post_id=result where slug=p_slug;
 return result;
end $$;
revoke all on function public.journal_import_legacy(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.journal_import_legacy(uuid,text,jsonb) to service_role;
create function public.journal_asset_is_public(p_asset uuid) returns boolean language sql stable security invoker set search_path='' as $$
 select exists(select 1 from public.journal_version_assets a join public.journal_posts p on p.published_version_id=a.version_id where a.asset_id=p_asset and p.status='published');
$$;
revoke all on function public.journal_asset_is_public(uuid) from public,anon,authenticated;
grant execute on function public.journal_asset_is_public(uuid) to service_role;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('journal-media','journal-media',false,6000000,array['image/webp']) on conflict(id) do update set public=false;
create policy "Journal media denies direct browser access" on storage.objects as restrictive for all to anon,authenticated using(bucket_id<>'journal-media') with check(bucket_id<>'journal-media');
notify pgrst,'reload schema';
commit;
