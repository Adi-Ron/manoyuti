-- Run after the psychologist onboarding migration. No client data is deleted.
begin;
create extension if not exists btree_gist with schema extensions;

create table public.psychologist_availability (
  psychologist_id uuid primary key references public.psychologists(id) on delete cascade,
  published boolean not null default false,
  windows jsonb not null default '[]' check (jsonb_typeof(windows) = 'array' and jsonb_array_length(windows) <= 21),
  notice_hours integer not null default 12 check (notice_hours between 1 and 168),
  horizon_days integer not null default 30 check (horizon_days between 1 and 90),
  buffer_minutes integer not null default 10 check (buffer_minutes between 0 and 60),
  excluded_dates text[] not null default '{}', updated_at timestamptz not null default now()
);
alter table public.booking_requests
  add column scheduled_end timestamptz,
  add column note_ciphertext text,
  add column calendar_consent boolean not null default false,
  add column client_request_id uuid unique,
  add column revision integer not null default 1;

-- Existing appointments get conservative service-specific durations and a 10-minute buffer.
update public.booking_requests set scheduled_end = scheduled_at +
  make_interval(mins => case service_type when 'couples' then 85 when 'assessment' then 70 when 'fertility' then 70 else 60 end)
where scheduled_at is not null;

-- Install checks after backfilling old rows. NOT VALID still checks every updated row,
-- so installing the note check earlier would reject this update on legacy notes.
-- The transaction retains the ALTER TABLE lock throughout; no unguarded writes can interleave.
-- Existing notes are preserved for the separate encryption backfill.
alter table public.booking_requests add constraint no_new_plaintext_booking_notes check(note is null) not valid;
alter table public.booking_requests add constraint valid_appointment_range check(scheduled_at is null or (scheduled_end is not null and scheduled_end>scheduled_at));

-- If old appointments already overlap, stop with an actionable message instead of removing them.
do $$ begin
  if exists (select 1 from public.booking_requests a join public.booking_requests b
    on a.id < b.id and coalesce(a.psychologist_id, '00000000-0000-0000-0000-000000000000'::uuid) = coalesce(b.psychologist_id, '00000000-0000-0000-0000-000000000000'::uuid)
    and a.status in ('pending','confirmed') and b.status in ('pending','confirmed')
    and tstzrange(a.scheduled_at,a.scheduled_end,'[)') && tstzrange(b.scheduled_at,b.scheduled_end,'[)')
    and a.scheduled_at is not null and b.scheduled_at is not null)
  then raise exception 'Existing active appointments overlap. Review their times in booking_requests before rerunning this migration.'; end if;
end $$;
alter table public.booking_requests add constraint appointments_do_not_overlap exclude using gist (
  (coalesce(psychologist_id, '00000000-0000-0000-0000-000000000000'::uuid)) with =,
  tstzrange(scheduled_at,scheduled_end,'[)') with &&
) where (status in ('pending','confirmed') and scheduled_at is not null);

create table public.clinical_records (
  booking_id uuid primary key references public.booking_requests(id) on delete restrict,
  ciphertext text not null, updated_by uuid not null references auth.users(id), updated_at timestamptz not null default now()
);
create table public.clinical_files (
  id uuid primary key default gen_random_uuid(), booking_id uuid not null references public.booking_requests(id) on delete restrict,
  storage_path text not null unique, metadata_ciphertext text not null, uploaded_by uuid not null references auth.users(id), created_at timestamptz not null default now()
);
create table public.privacy_audit (
  id bigint generated always as identity primary key, actor_id uuid, record_id uuid,
  action text not null check (length(action) <= 80), outcome text not null default 'allowed', created_at timestamptz not null default now()
);
create index privacy_audit_record on public.privacy_audit(record_id, created_at desc);
create table public.privacy_requests (
  id uuid primary key default gen_random_uuid(), booking_id uuid not null references public.booking_requests(id),
  kind text not null check (kind in ('deletion','export')), status text not null default 'requested' check (status in ('requested','reviewing','retention_hold','fulfilled')),
  created_at timestamptz not null default now(), reviewed_at timestamptz, reviewed_by uuid references auth.users(id), unique (booking_id,kind)
);
create table public.booking_changes (
  id uuid primary key default gen_random_uuid(), booking_id uuid not null references public.booking_requests(id),
  requested_start timestamptz not null, booking_revision integer not null,
  status text not null default 'pending' check (status in ('pending','accepted','declined','superseded')),
  created_at timestamptz not null default now(), resolved_at timestamptz
);
create unique index one_pending_change on public.booking_changes(booking_id) where status='pending';
create table public.private_rate_limits (key text primary key, count integer not null, expires_at timestamptz not null);
create table public.booking_access_codes (
  id uuid primary key default gen_random_uuid(), booking_id uuid not null references public.booking_requests(id),
  code_hash text not null, expires_at timestamptz not null default now()+interval '10 minutes', attempts integer not null default 0,
  used_at timestamptz, created_at timestamptz not null default now()
);
create table public.appointment_outbox (
  id uuid primary key default gen_random_uuid(), booking_id uuid not null references public.booking_requests(id),
  kind text not null check(kind in ('confirmation','reminder','cancellation','google_cancel','google_reschedule')),
  revision integer not null, event_id text, due_at timestamptz not null,
  state text not null default 'pending' check(state in ('pending','sending','sent','review','obsolete','unavailable')),
  claimed_at timestamptz, claim_id uuid, completed_at timestamptz, unique(booking_id,kind,revision)
);
create index due_outbox on public.appointment_outbox(due_at) where state='pending';

-- Every sensitive table is denied to direct browser/Data API access, including old admin JWTs.
do $$ declare t text; begin
  foreach t in array array['psychologist_availability','clinical_records','clinical_files','privacy_audit','privacy_requests','booking_changes','private_rate_limits','booking_access_codes','appointment_outbox'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from public,anon,authenticated',t);
    execute format('grant select,insert,update,delete on public.%I to service_role',t);
  end loop;
end $$;
revoke all on public.booking_requests from public,anon,authenticated;
grant select,insert,update,delete on public.booking_requests to service_role;
grant usage,select on sequence public.privacy_audit_id_seq to service_role;
-- Audit entries cannot be edited or removed by the application credential.
revoke update,delete on public.privacy_audit from service_role;

-- A valid JWT alone can outlive logout. Sensitive staff requests also verify the live Auth session.
create schema if not exists private;
create function private.staff_session_exists(p_user uuid,p_session uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from auth.sessions where id=p_session and user_id=p_user and (not_after is null or not_after>now()));
$$;
revoke all on function private.staff_session_exists(uuid,uuid) from public,anon,authenticated;
grant usage on schema private to service_role;
grant execute on function private.staff_session_exists(uuid,uuid) to service_role;
create function public.check_staff_session(p_user uuid,p_session uuid) returns boolean
language sql stable security invoker set search_path='' as $$select private.staff_session_exists(p_user,p_session);$$;
revoke all on function public.check_staff_session(uuid,uuid) from public,anon,authenticated;
grant execute on function public.check_staff_session(uuid,uuid) to service_role;

create function public.consume_private_rate_limit(p_key text,p_limit integer,p_seconds integer) returns boolean
language plpgsql security invoker set search_path='' as $$ declare n integer; begin
  if p_limit not between 1 and 1000 or p_seconds not between 1 and 86400 then return false; end if;
  insert into public.private_rate_limits as r(key,count,expires_at) values(p_key,1,now()+make_interval(secs=>p_seconds))
  on conflict(key) do update set count=case when r.expires_at<=now() then 1 else r.count+1 end,
    expires_at=case when r.expires_at<=now() then now()+make_interval(secs=>p_seconds) else r.expires_at end returning count into n;
  return n<=p_limit;
end $$;
create function public.verify_booking_access_code(p_id uuid,p_hash text) returns uuid
language plpgsql security invoker set search_path='' as $$ declare c public.booking_access_codes; begin
  select * into c from public.booking_access_codes where id=p_id for update;
  if not found or c.expires_at<=now() or c.used_at is not null or c.attempts>=5 then return null; end if;
  update public.booking_access_codes set attempts=attempts+1 where id=p_id;
  if c.code_hash<>p_hash then return null; end if;
  update public.booking_access_codes set used_at=now() where id=p_id;
  return c.booking_id;
end $$;

create function public.set_appointment_range() returns trigger language plpgsql security invoker set search_path='' as $$
declare buffer integer; begin
  if new.scheduled_at is null then new.scheduled_end=null; return new; end if;
  if TG_OP='INSERT' or new.scheduled_at is distinct from old.scheduled_at or new.service_type is distinct from old.service_type or new.psychologist_id is distinct from old.psychologist_id then
    select buffer_minutes into buffer from public.psychologist_availability where psychologist_id=new.psychologist_id;
    new.scheduled_end=new.scheduled_at+make_interval(mins=>case new.service_type when 'couples' then 75 when 'assessment' then 60 when 'fertility' then 60 else 50 end+coalesce(buffer,10));
  end if;
  return new;
end $$;
create trigger appointment_range before insert or update on public.booking_requests for each row execute function public.set_appointment_range();

create function public.reserve_available_booking(p_booking jsonb,p_start timestamptz) returns uuid
language plpgsql security invoker set search_path='' as $$
declare a public.psychologist_availability; psy uuid; mins integer; local_start timestamp; local_end timestamp; result uuid; begin
  psy=(p_booking->>'psychologist_id')::uuid;
  select * into a from public.psychologist_availability where psychologist_id=psy for update;
  if not found or not a.published or not exists(select 1 from public.psychologists where id=psy and is_active and onboarding_completed_at is not null) then raise exception 'Unavailable psychologist'; end if;
  if p_start<now()+make_interval(hours=>a.notice_hours) or p_start>now()+make_interval(days=>a.horizon_days) then raise exception 'Outside booking window'; end if;
  mins=case p_booking->>'service_type' when 'couples' then 75 when 'assessment' then 60 when 'fertility' then 60 else 50 end;
  local_start=p_start at time zone 'Asia/Kolkata'; local_end=local_start+make_interval(mins=>mins+a.buffer_minutes);
  if to_char(local_start,'YYYY-MM-DD')=any(a.excluded_dates) or extract(minute from local_start)::integer%15<>0 or extract(second from local_start)<>0
    or not exists(select 1 from jsonb_array_elements(a.windows) w where (w->>'day')::integer=extract(isodow from local_start)::integer-1
    and local_start::time>=(w->>'start')::time and local_end::date=local_start::date and local_end::time<=(w->>'end')::time)
  then raise exception 'Outside working hours'; end if;
  insert into public.booking_requests(id,service_type,format,preferred_days,preferred_times,name,email,phone,is_returning,consent,psychologist_id,scheduled_at,note_ciphertext,calendar_consent,client_request_id)
  values((p_booking->>'id')::uuid,p_booking->>'service_type',p_booking->>'format',array(select jsonb_array_elements_text(p_booking->'preferred_days')),array(select jsonb_array_elements_text(p_booking->'preferred_times')),
    p_booking->>'name',p_booking->>'email',p_booking->>'phone',coalesce((p_booking->>'is_returning')::boolean,false),true,psy,p_start,p_booking->>'note_ciphertext',coalesce((p_booking->>'calendar_consent')::boolean,false),(p_booking->>'client_request_id')::uuid)
  returning id into result;
  return result;
end $$;

create function public.queue_appointment_messages() returns trigger language plpgsql security invoker set search_path='' as $$ begin
  if new.status='confirmed' and (old.status is distinct from 'confirmed' or old.scheduled_at is distinct from new.scheduled_at) then
    if old.status='confirmed' and old.scheduled_at is distinct from new.scheduled_at and old.google_event_id is not null then
      insert into public.appointment_outbox(booking_id,kind,revision,event_id,due_at) values(new.id,'google_reschedule',new.revision,old.google_event_id,now()) on conflict do nothing;
    end if;
    insert into public.appointment_outbox(booking_id,kind,revision,due_at) values(new.id,'confirmation',new.revision,now()) on conflict do nothing;
    if new.scheduled_at>now()+interval '1 hour' then
      insert into public.appointment_outbox(booking_id,kind,revision,due_at) values(new.id,'reminder',new.revision,
        case when new.scheduled_at>now()+interval '25 hours' then new.scheduled_at-interval '24 hours' else new.scheduled_at-interval '1 hour' end) on conflict do nothing;
    end if;
  end if;
  if new.status='cancelled' and old.status is distinct from 'cancelled' then
    insert into public.appointment_outbox(booking_id,kind,revision,due_at) values(new.id,'cancellation',new.revision,now()) on conflict do nothing;
    if old.google_event_id is not null then insert into public.appointment_outbox(booking_id,kind,revision,event_id,due_at) values(new.id,'google_cancel',new.revision,old.google_event_id,now()) on conflict do nothing; end if;
  end if;
  return new;
end $$;
create trigger appointment_messages after update on public.booking_requests for each row execute function public.queue_appointment_messages();
create function public.claim_appointment_jobs(p_limit integer) returns setof public.appointment_outbox
language sql security invoker set search_path='' as $$
  update public.appointment_outbox set state='sending',claimed_at=now(),claim_id=gen_random_uuid()
  where id in(select id from public.appointment_outbox where state='pending' and due_at<=now() order by due_at for update skip locked limit least(greatest(p_limit,1),30)) returning *;
$$;

-- Acceptance retains the old appointment until a single atomic update can reserve the new time.
create function public.resolve_booking_change(p_id uuid,p_psychologist uuid,p_accept boolean) returns uuid
language plpgsql security invoker set search_path='' as $$
declare c public.booking_changes; b public.booking_requests; begin
  select * into c from public.booking_changes where id=p_id for update;
  if not found or c.status<>'pending' then raise exception 'Change request unavailable'; end if;
  select * into b from public.booking_requests where id=c.booking_id for update;
  if not found or (p_psychologist is not null and b.psychologist_id is distinct from p_psychologist) then raise exception 'Change request unavailable'; end if;
  if p_accept then
    if b.status not in ('pending','confirmed') or b.revision<>c.booking_revision or b.confirmation_sending_at is not null or c.requested_start<=now() then raise exception 'Appointment changed; refresh before accepting'; end if;
    update public.booking_requests set scheduled_at=c.requested_start,revision=revision+1,confirmation_sent_at=null,updated_at=now() where id=b.id;
  end if;
  update public.booking_changes set status=case when p_accept then 'accepted' else 'declined' end,resolved_at=now() where id=c.id;
  return b.id;
end $$;

revoke all on function public.consume_private_rate_limit(text,integer,integer),public.verify_booking_access_code(uuid,text),public.set_appointment_range(),public.reserve_available_booking(jsonb,timestamptz),public.queue_appointment_messages(),public.claim_appointment_jobs(integer) from public,anon,authenticated;
grant execute on function public.consume_private_rate_limit(text,integer,integer),public.verify_booking_access_code(uuid,text),public.set_appointment_range(),public.reserve_available_booking(jsonb,timestamptz),public.queue_appointment_messages(),public.claim_appointment_jobs(integer) to service_role;
revoke all on function public.resolve_booking_change(uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function public.resolve_booking_change(uuid,uuid,boolean) to service_role;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('clinical-files','clinical-files',false,6000000,array['application/octet-stream']) on conflict(id) do update set public=false,file_size_limit=6000000,allowed_mime_types=array['application/octet-stream'];
create policy "Clinical files deny browser access" on storage.objects as restrictive for all to anon,authenticated using(bucket_id<>'clinical-files') with check(bucket_id<>'clinical-files');
notify pgrst,'reload schema';
commit;
