-- Run this entire file in Manoyuti's Supabase SQL Editor.
-- Additive: preserves existing bookings, notes, access rules and slot reservations.
begin;

alter table public.booking_requests add column if not exists care_plan jsonb;

create or replace function public.valid_booking_care_plan(plan jsonb, service text)
returns boolean language plpgsql immutable security invoker set search_path = '' as $$
declare months integer; frequency integer; unit integer; tier integer; code text;
begin
  if plan is null then return true; end if;
  if jsonb_typeof(plan) <> 'object' or service is null or service not in ('individual','couples','fertility') then return false; end if;
  if plan - array['version','code','months','sessions_per_month','sessions','unit_price','total','currency','provisional'] <> '{}'::jsonb
    or not (plan ?& array['version','code','months','sessions_per_month','sessions','unit_price','total','currency','provisional']) then return false; end if;
  if plan->'version' <> '1'::jsonb or plan->'currency' <> '"INR"'::jsonb or plan->'provisional' <> 'true'::jsonb then return false; end if;
  if jsonb_typeof(plan->'code') <> 'string' or jsonb_typeof(plan->'months') <> 'number' or jsonb_typeof(plan->'sessions_per_month') <> 'number'
    or (plan->>'months') !~ '^[0-9]{1,2}$' or (plan->>'sessions_per_month') !~ '^[0-9]$' then return false; end if;
  months = (plan->>'months')::integer; frequency = (plan->>'sessions_per_month')::integer; code = plan->>'code';
  if months not between 1 and 12 or frequency not between 1 and 8 or code not in ('month','quarter','halfyear','custom') then return false; end if;
  if code <> 'custom' and (frequency <> 4 or months <> case code when 'month' then 1 when 'quarter' then 3 else 6 end) then return false; end if;
  tier = case when months >= 6 then 3 when months >= 3 then 2 else 1 end;
  unit = case service when 'individual' then (array[1400,1300,1200])[tier]
    when 'couples' then (array[2800,2600,2400])[tier] else (array[1850,1750,1600])[tier] end;
  return coalesce(plan->'sessions' = to_jsonb(months * frequency) and plan->'unit_price' = to_jsonb(unit)
    and plan->'total' = to_jsonb(months * frequency * unit), false);
end $$;

alter table public.booking_requests drop constraint if exists valid_care_plan;
alter table public.booking_requests add constraint valid_care_plan check (public.valid_booking_care_plan(care_plan,service_type));

-- The original slot RPC intentionally enumerates columns. This wrapper saves
-- its plan in the same transaction; a failure rolls the reservation back too.
create or replace function public.reserve_care_plan_booking(p_booking jsonb, p_start timestamptz)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare result uuid;
begin
  if p_booking->'care_plan' is null or not public.valid_booking_care_plan(p_booking->'care_plan',p_booking->>'service_type') then
    raise exception 'Invalid care plan' using errcode = '22023';
  end if;
  result = public.reserve_available_booking(p_booking - 'care_plan',p_start);
  update public.booking_requests set care_plan = p_booking->'care_plan' where id = result;
  return result;
end $$;

create or replace function public.care_plan_booking_ready()
returns boolean language sql stable security invoker set search_path = '' as $$
  select to_regprocedure('public.reserve_care_plan_booking(jsonb,timestamptz)') is not null
    and exists(select 1 from information_schema.columns where table_schema='public' and table_name='booking_requests' and column_name='care_plan');
$$;

revoke all on function public.valid_booking_care_plan(jsonb,text) from public,anon,authenticated;
revoke all on function public.reserve_care_plan_booking(jsonb,timestamptz) from public,anon,authenticated;
revoke all on function public.care_plan_booking_ready() from public,anon,authenticated;
grant execute on function public.valid_booking_care_plan(jsonb,text) to service_role;
grant execute on function public.reserve_care_plan_booking(jsonb,timestamptz) to service_role;
grant execute on function public.care_plan_booking_ready() to service_role;
comment on column public.booking_requests.care_plan is 'Versioned, provisional operational quote; contains no questionnaire responses or prepaid session entitlement.';
notify pgrst, 'reload schema';
commit;
