-- OWNER SETUP TEMPLATE, not part of the migration. No embedded credentials.
-- Create Vault secrets named manoyuti_worker_url and manoyuti_worker_secret in Supabase.
-- URL value: https://manoyuti.vercel.app/api/jobs/appointments
-- Secret value: exactly the APPOINTMENT_WORKER_SECRET configured on Vercel.
-- Enable pg_cron and pg_net in the Supabase dashboard first.
-- Run once; if the named job already exists, unschedule/edit it through the dashboard.
select cron.schedule('manoyuti-appointment-worker','*/5 * * * *', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name='manoyuti_worker_url'),
    headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name='manoyuti_worker_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000
  );
$$);
