-- Earlier appointments for clients who explicitly ask to receive offers.
begin;

create table if not exists public.appointment_waitlist (
  booking_id uuid primary key references public.booking_requests(id) on delete cascade,
  joined_at timestamptz not null default now()
);

create table if not exists public.appointment_waitlist_offers (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.appointment_waitlist(booking_id) on delete cascade,
  revision integer not null,
  starts_at timestamptz not null,
  expires_at timestamptz not null,
  state text not null default 'queued' check (state in ('queued','checking','sending','sent','review','closed')),
  next_check timestamptz not null default now(),
  unique (booking_id, revision, starts_at)
);
create index if not exists waitlist_due on public.appointment_waitlist_offers(next_check) where state in ('queued','checking');
alter table public.appointment_waitlist enable row level security;
alter table public.appointment_waitlist_offers enable row level security;
revoke all on public.appointment_waitlist, public.appointment_waitlist_offers from public, anon, authenticated;
grant select,insert,update,delete on public.appointment_waitlist,public.appointment_waitlist_offers to service_role;

create or replace function public.set_earlier_appointment_alerts(p_booking uuid,p_join boolean)
returns void language plpgsql security invoker set search_path='' as $$
declare b public.booking_requests;
begin
  select * into strict b from public.booking_requests where id=p_booking for update;
  if p_join then
    if b.status is distinct from 'confirmed' or b.psychologist_id is null or b.scheduled_at is null or b.scheduled_at<=now() then
      raise exception 'A future confirmed appointment with a psychologist is required';
    end if;
    insert into public.appointment_waitlist(booking_id) values(b.id) on conflict do nothing;
  else
    delete from public.appointment_waitlist where booking_id=b.id;
  end if;
end $$;

create or replace function public.offer_released_appointment()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
  -- An enrolment belongs to the appointment the client originally chose.
  if new.status is distinct from old.status or new.scheduled_at is distinct from old.scheduled_at
     or new.psychologist_id is distinct from old.psychologist_id or new.revision is distinct from old.revision then
    delete from public.appointment_waitlist where booking_id=new.id;
  end if;
  if old.status not in ('pending','confirmed') or old.scheduled_at is null or old.scheduled_at<=now()
    or old.psychologist_id is null or (new.status in ('pending','confirmed')
      and old.scheduled_at is not distinct from new.scheduled_at and old.psychologist_id is not distinct from new.psychologist_id) then
    return new;
  end if;
  -- Only notify people with the same clinician and meeting format; the worker
  -- checks that the full service duration fits working hours and Google Calendar.
  insert into public.appointment_waitlist_offers(booking_id,revision,starts_at,expires_at)
  select b.id,b.revision,old.scheduled_at,least(old.scheduled_at,now()+interval '24 hours')
  from public.appointment_waitlist w join public.booking_requests b on b.id=w.booking_id
  where b.psychologist_id=old.psychologist_id and b.format=old.format
    and b.status='confirmed' and b.scheduled_at>old.scheduled_at and b.id<>old.id
  for key share of w skip locked
  on conflict do nothing;
  return new;
end $$;

drop trigger if exists earlier_appointment_offers on public.booking_requests;
create trigger earlier_appointment_offers after update of status, scheduled_at, psychologist_id, revision
  on public.booking_requests for each row execute function public.offer_released_appointment();

create or replace function public.claim_earlier_appointment_offer()
returns setof public.appointment_waitlist_offers language sql security invoker set search_path='' as $$
  update public.appointment_waitlist_offers set state='checking',next_check=now()+interval '2 minutes'
  where id=(select id from public.appointment_waitlist_offers
    where state in ('queued','checking') and next_check<=now() and expires_at>now()
    order by next_check,id for update skip locked limit 1) returning *;
$$;

create or replace function public.accept_earlier_appointment(p_booking uuid,p_offer uuid)
returns void language plpgsql security invoker set search_path='' as $$
declare b public.booking_requests; o public.appointment_waitlist_offers; a public.psychologist_availability;
        local_start timestamp; local_end timestamp;
begin
  select * into strict b from public.booking_requests where id=p_booking for update;
  select * into strict o from public.appointment_waitlist_offers
    where id=p_offer and booking_id=b.id for update;
  if o.state not in ('sent','sending','review') or o.revision<>b.revision or o.expires_at<=now()
     or b.status is distinct from 'confirmed' or b.scheduled_at is null or o.starts_at>=b.scheduled_at
     or b.confirmation_sending_at is not null then raise exception 'Offer no longer available'; end if;
  select * into strict a from public.psychologist_availability where psychologist_id=b.psychologist_id for update;
  local_start=o.starts_at at time zone 'Asia/Kolkata';
  local_end=local_start+make_interval(mins=>a.buffer_minutes+
    case b.service_type when 'couples' then 75 when 'assessment' then 60 when 'fertility' then 60 else 50 end);
  if not a.published or not exists (select 1 from public.psychologists where id=b.psychologist_id and is_active and onboarding_completed_at is not null)
    or o.starts_at < now()+make_interval(hours=>a.notice_hours)
    or o.starts_at > now()+make_interval(days=>a.horizon_days)
    or to_char(local_start,'YYYY-MM-DD')=any(a.excluded_dates)
    or extract(minute from local_start)::integer % 15 <> 0 or extract(second from local_start)<>0
    or not exists(select 1 from jsonb_array_elements(a.windows) w
      where (w->>'day')::integer=extract(isodow from local_start)::integer-1
      and local_start::time>=(w->>'start')::time and local_end::date=local_start::date and local_end::time<=(w->>'end')::time)
    then raise exception 'Outside working hours'; end if;
  -- The existing exclusion constraint resolves racing reservations. Its failure
  -- rolls back this transaction, including any calendar and notification jobs.
  update public.booking_requests set scheduled_at=o.starts_at,revision=revision+1,
    confirmation_sent_at=null,updated_at=now() where id=b.id;
  update public.booking_changes set status='superseded',resolved_at=now() where booking_id=b.id and status='pending';
end $$;

revoke all on function public.offer_released_appointment(),public.claim_earlier_appointment_offer(),
 public.set_earlier_appointment_alerts(uuid,boolean), public.accept_earlier_appointment(uuid,uuid) from public,anon,authenticated;
grant execute on function public.offer_released_appointment(),public.claim_earlier_appointment_offer(),
 public.set_earlier_appointment_alerts(uuid,boolean), public.accept_earlier_appointment(uuid,uuid) to service_role;
notify pgrst,'reload schema';
commit;
