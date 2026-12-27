begin;

-- Only retry a confirmation for the current booking revision and assigned staff member.
create or replace function public.retry_booking_confirmation(p_job uuid, p_psychologist uuid)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  appointment public.booking_requests;
  delivery public.appointment_outbox;
begin
  select b.* into appointment
    from public.booking_requests b join public.appointment_outbox j on j.booking_id = b.id
    where j.id = p_job and b.status = 'confirmed'
      and (p_psychologist is null or b.psychologist_id = p_psychologist)
    for update of b;
  if not found then return false; end if;

  select * into delivery from public.appointment_outbox
    where id = p_job and kind = 'confirmation' and revision = appointment.revision
      and state in ('review', 'unavailable') for update;
  if not found then return false; end if;

  -- If a calendar update failed, the worker must finish it before mailing the client.
  update public.appointment_outbox
    set state = 'pending', due_at = now(), claimed_at = null, claim_id = null, completed_at = null
    where booking_id = appointment.id and revision = appointment.revision
      and (id = delivery.id or (kind = 'google_reschedule' and state = 'review'));
  return true;
end;
$$;
revoke all on function public.retry_booking_confirmation(uuid,uuid) from public, anon, authenticated;
grant execute on function public.retry_booking_confirmation(uuid,uuid) to service_role;
notify pgrst, 'reload schema';
commit;
