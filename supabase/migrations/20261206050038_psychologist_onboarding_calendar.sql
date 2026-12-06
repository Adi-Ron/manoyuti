begin;

alter table public.psychologists
  add column if not exists contact_email text,
  add column if not exists age integer check (age between 18 and 100),
  add column if not exists specialisation text check (char_length(specialisation) <= 160),
  add column if not exists experience_band text check (experience_band in ('under_1','1_3','4_7','8_12','13_plus')),
  add column if not exists photo_path text,
  add column if not exists onboarding_completed_at timestamptz,
  add column if not exists updated_at timestamptz not null default now();

-- Existing and new psychologists complete onboarding once; no booking is removed.
alter table public.psychologists enable row level security;
revoke all on public.psychologists from public, anon, authenticated;
grant select, insert, update, delete on public.psychologists to service_role;

create table if not exists public.psychologist_google_connections (
  psychologist_id uuid primary key references public.psychologists(id) on delete cascade,
  calendar_email text not null,
  refresh_token_encrypted text not null,
  scope text not null,
  connected_at timestamptz not null default now(),
  last_synced_at timestamptz
);
alter table public.psychologist_google_connections enable row level security;
revoke all on public.psychologist_google_connections from public, anon, authenticated;
grant select, insert, update, delete on public.psychologist_google_connections to service_role;

alter table public.booking_requests add column if not exists google_event_id text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('psychologist-photos', 'psychologist-photos', false, 1048576, array['image/webp'])
on conflict (id) do update set public = false, file_size_limit = 1048576, allowed_mime_types = array['image/webp'];

-- Authenticated upload/download access is mediated by the server, even if the
-- project already has a broad permissive policy for other storage buckets.
drop policy if exists "Psychologist photos use server routes" on storage.objects;
create policy "Psychologist photos use server routes" on storage.objects
  as restrictive for all to anon, authenticated
  using (bucket_id <> 'psychologist-photos')
  with check (bucket_id <> 'psychologist-photos');

notify pgrst, 'reload schema';
commit;
