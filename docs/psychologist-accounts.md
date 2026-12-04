# Psychologist accounts and booking assignment

## Rollout

1. Apply `supabase/migrations/20261204070238_psychologist_accounts.sql` to the existing Manoyuti Supabase project. The migration preserves existing requests and adds psychologist records, appointment fields and an indexed booking assignment. It also prevents clients from changing their own role.
2. Deploy this version with the existing production Supabase environment variables. No new environment variables are required.
3. Sign in as the administrator at `/admin/login`, then open **People**. Add the psychologist’s name, login email, initial password and optional public introduction. Share the login details privately; no password is stored in profile records or returned by the API.
4. The psychologist signs in at `/admin/login`. Their workspace contains **Bookings** and **Account**. They can change their own password under Account.
5. On `/booking`, clients select a psychologist or the practice team. Assigned requests appear in that psychologist’s workspace and the administrator’s booking list. Existing unassigned requests stay with the practice team.

## Booking approval and notifications

- Psychologists can approve only their assigned requests. The administrator can approve all requests.
- With email configured, new-request notices go to the selected psychologist, and confirmation replies are directed to that psychologist. Unassigned requests retain the existing practice recipient.
- With email off, the therapist can confirm a session without sending email. The interface and private booking-status page show that no email was sent. Session details must then be shared with the client directly.
- Google Meet uses the existing practice Calendar integration. When confirmation email is unchecked, the new Calendar event has no attendees and does not send client invitations.
- Deactivating a psychologist immediately blocks their workspace access and removes them from new booking choices. Their existing records remain visible to the administrator.

## Verification

Run `node --test tests/*.test.cjs` and `npm run build`.

The automated suite covers account validation/provisioning/rollback, admin-only account actions, live account deactivation checks, safe public directory fields, booking assignment/recipient validation, cross-psychologist access denial, concurrent confirmation and email-free approvals.

After applying the database update, verify with two disposable psychologist accounts and a synthetic booking: log in as each psychologist, confirm that only the assigned psychologist can see/approve the request, and verify that the administrator sees the same assignment and confirmation. Do not use a real client record for testing.
