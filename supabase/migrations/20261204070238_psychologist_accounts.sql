-- Psychologist logins are created through the admin-only server route.
-- Preserve all existing bookings. Unassigned requests stay with the practice team.
begin;

create table if not exists public.psychologists (
  id uuid primary key references auth.users(id) on delete restrict,
  full_name text not null check (char_length(full_name) between 1 and 120),
  email text not null unique,
  bio text not null default '' check (char_length(bio) <= 500),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.psychologists enable row level security;
-- This table includes private login emails. Only the trusted server accesses it.
-- The public directory route returns an explicit name/introduction allowlist.
revoke all on public.psychologists from public, anon, authenticated;
grant select, insert, update, delete on public.psychologists to service_role;

alter table public.booking_requests
  add column if not exists psychologist_id uuid references public.psychologists(id) on delete restrict,
  add column if not exists scheduled_at timestamptz,
  add column if not exists session_location text,
  add column if not exists confirmation_sent_at timestamptz,
  add column if not exists confirmation_sending_at timestamptz,
  add column if not exists request_notified_at timestamptz,
  add column if not exists request_notification_sending_at timestamptz;

create index if not exists idx_booking_psychologist_created on public.booking_requests(psychologist_id, created_at desc);
alter table public.booking_requests enable row level security;
-- Every booking write is validated and authorized by a server route.
revoke insert, update, delete on public.booking_requests from public, anon, authenticated;

-- An authenticated person must never be able to grant themselves admin access.
revoke insert, update on public.profiles from public, anon, authenticated;
revoke update (id, role, created_at, updated_at) on public.profiles from public, anon, authenticated;
grant update (full_name, phone) on public.profiles to authenticated;

notify pgrst, 'reload schema';
commit;
