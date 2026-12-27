begin;

-- The original request holds the agreed provisional quote. Additional appointments
-- reference it; existing single sessions and existing bundle requests need no backfill.
alter table public.booking_requests add column if not exists bundle_root_id uuid
  references public.booking_requests(id) on delete restrict;
create index if not exists booking_bundle_visits on public.booking_requests(bundle_root_id)
  where bundle_root_id is not null;
alter table public.booking_requests add column if not exists bundle_activated_at timestamptz;
update public.booking_requests set bundle_activated_at=coalesce(confirmation_sent_at,updated_at,created_at)
  where care_plan is not null and bundle_activated_at is null
    and (status in ('confirmed','completed') or confirmation_sent_at is not null);
create or replace function public.activate_confirmed_bundle() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if new.care_plan is not null and new.status in ('confirmed','completed') then
    new.bundle_activated_at=coalesce(new.bundle_activated_at,now());
  end if;
  return new;
end $$;
drop trigger if exists activate_confirmed_bundle on public.booking_requests;
create trigger activate_confirmed_bundle before insert or update of care_plan,status on public.booking_requests
  for each row execute function public.activate_confirmed_bundle();

create or replace function public.request_bundle_visit(p_source uuid, p_booking jsonb, p_start timestamptz)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  root public.booking_requests;
  source_root uuid;
  source_email text;
  used integer;
  booked uuid;
begin
  select coalesce(bundle_root_id,id), lower(email) into source_root, source_email
    from public.booking_requests where id = p_source;
  select * into root from public.booking_requests where id = source_root for update;
  if not found or root.care_plan is null or source_email is distinct from lower(root.email)
    or root.bundle_activated_at is null
    or lower(p_booking->>'email') is distinct from lower(root.email)
    or (p_booking->>'psychologist_id')::uuid is distinct from root.psychologist_id
    or p_booking->>'format' is distinct from root.format
    or p_booking->>'service_type' is distinct from root.service_type
    or p_booking ? 'care_plan' or p_booking->'consent' is distinct from 'true'::jsonb
  then raise exception 'This appointment does not match an active care plan' using errcode='P4101'; end if;

  -- Retries and simultaneous requests serialize on the same plan row.
  select id into booked from public.booking_requests where bundle_root_id=root.id
    and client_request_id=(p_booking->>'client_request_id')::uuid;
  if found then return booked; end if;
  select count(*) into used from public.booking_requests
    where (id=root.id or bundle_root_id=root.id) and status <> 'cancelled';
  if used >= (root.care_plan->>'sessions')::integer then
    raise exception 'All sessions in this plan are allocated' using errcode='P4102';
  end if;

  if p_start is not null then
    booked = public.reserve_available_booking(p_booking,p_start);
    update public.booking_requests set bundle_root_id=root.id where id=booked;
  else
    insert into public.booking_requests(
      id,bundle_root_id,psychologist_id,service_type,format,preferred_days,preferred_times,earliest_date,
      name,email,phone,is_returning,consent,calendar_consent,client_request_id,note_ciphertext)
    values ((p_booking->>'id')::uuid,root.id,root.psychologist_id,root.service_type,root.format,
      array(select jsonb_array_elements_text(p_booking->'preferred_days')),
      array(select jsonb_array_elements_text(p_booking->'preferred_times')),
      (p_booking->>'earliest_date')::date,p_booking->>'name',root.email,p_booking->>'phone',true,true,
      coalesce((p_booking->>'calendar_consent')::boolean,false),(p_booking->>'client_request_id')::uuid,
      p_booking->>'note_ciphertext') returning id into booked;
  end if;
  return booked;
end $$;

-- Aggregate counts stay accurate even for a long history of cancellations; the
-- client receives only the next time and totals, never private records by email.
create or replace function public.booking_plan_progress(p_source uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'plan',root.care_plan, 'active',root.bundle_activated_at is not null,
    'completed',count(*) filter(where visit.status='completed'),
    'scheduled',count(*) filter(where visit.status='confirmed'),
    'pending',count(*) filter(where visit.status='pending'),
    'next_at',min(visit.scheduled_at) filter(where visit.status='confirmed' and visit.scheduled_at >= now()),
    'visits',coalesce(jsonb_agg(jsonb_build_object('id',visit.id,'status',visit.status,'at',visit.scheduled_at)
      order by visit.scheduled_at nulls last,visit.created_at) filter(where visit.status <> 'cancelled'),'[]'::jsonb))
  from public.booking_requests source
  join public.booking_requests root on root.id=coalesce(source.bundle_root_id,source.id)
    and lower(source.email)=lower(root.email)
  join public.booking_requests visit on (visit.id=root.id or visit.bundle_root_id=root.id)
  where source.id=p_source and root.care_plan is not null group by root.id;
$$;

revoke all on function public.request_bundle_visit(uuid,jsonb,timestamptz),
  public.booking_plan_progress(uuid),public.activate_confirmed_bundle() from public, anon, authenticated;
grant execute on function public.request_bundle_visit(uuid,jsonb,timestamptz),
  public.booking_plan_progress(uuid),public.activate_confirmed_bundle() to service_role;
notify pgrst,'reload schema';
commit;
