# Confidential appointments

This extends the approved confidentiality design and appointment workflow. The home page and public colour theme stay unchanged.

## Access

Staff need TOTP two-factor authentication and a recent active session. Clients verify a short-lived email code before viewing or changing a booking. Booking links alone reveal no personal information. Each psychologist can see only assigned bookings. Practice administrators retain scheduling/contact access, but cannot read clinical notes or clinical files. Clinical data is separately encrypted using CLIENT_DATA_ENCRYPTION_KEY, with record-specific authenticated encryption. Infrastructure operators with access to both the server key and database remain privileged; this is not end-to-end encryption.

Staff verification expires after 30 minutes even when the page is active. The server also verifies that the Supabase Auth session still exists and MFA is still enrolled. Client access expires after 20 minutes. Private pages use a nonce-based content security policy that blocks third-party scripts and session replay.

## Scheduling

Psychologists publish weekly working windows in IST, with notice, buffer and booking horizon. Exact slots are filtered against active Manoyuti reservations and Google primary-calendar busy events. Google failures close slot booking rather than assuming availability. Google access covers only the connected primary calendar; external changes after a check cannot be locked transactionally. A database exclusion constraint serializes all local reservations, including manual confirmations. A selected slot is a request awaiting therapist approval, not automatic clinical acceptance. Rescheduling requests preserve the original confirmed appointment until accepted. Cancelling releases the local reservation and queues Google cancellation and a discreet email.

## Notifications

A transactional outbox queues confirmations, cancellation notices and reminders with deterministic identifiers. Claimed jobs cannot be delivered by simultaneous workers. Unknown SMTP outcomes are marked for review rather than blindly resent. Google event titles and messages omit diagnosis and clinical notes. Calendar sharing/invitations are optional and require explicit client consent. A protected worker endpoint supports scheduled invocation; SMTP/Resend and a scheduler must actually be configured before reminders are operational. Vercel Hobby runs cron only daily; precise reminders require an authorized external scheduler or Supabase Cron calling the endpoint every five minutes.

Reminders are queued 24 hours before the appointment when there is enough notice, or one hour beforehand for shorter-notice confirmations. Each worker invocation claims one job at a time, up to three jobs within its time budget. Monitor queue length when scaling the practice; increase worker frequency or capacity when needed. Delivery means provider acceptance, not guaranteed inbox receipt. A changed or cancelled appointment invalidates old queued reminders.

## Framework security

The branch upgrades Next.js to 15.5.29 and React to 19.3.1, migrates async request APIs, and pins patched PostCSS/cross-spawn overrides. The production dependency audit was clean on 7 December 2026. Homepage layout and content are unchanged; existing mobile journey tests remain part of the regression suite. Development-only tooling advisories must be reviewed separately and are not a reason to expose test services publicly.

## Confidentiality controls

Private routes use no-store, no-referrer, noindex and no third-party session replay. Audit records identify actor, action, record and outcome, never client contents. Uploads are encrypted, private, size/type limited and downloaded through an authenticated authorization check. Retention requests are recorded for review. Automatic permanent deletion stays disabled, as requested on 7 December 2026; the practice must choose a professionally appropriate retention policy first. No existing client data is silently deleted. Legacy plaintext booking notes must be encrypted with the provided server-side backfill before the rollout is considered complete.

## Verification and rollout

Tests cover ownership, clinical access, encryption tampering, OTP expiry/attempt limits, concurrent reservations, Google failures, rescheduling/cancellation and notification claims. The schema migration must be run by the database owner. Do not promote a release needing that schema before migration and secret setup. Use synthetic data and fake mail/Google transports during automated testing; never send test messages to real clients.

1. Run `supabase/migrations/20261207075543_confidential_scheduling.sql` in the existing Manoyuti project. It stops rather than silently changing overlapping old appointments. Review any overlaps and rerun the transaction.
2. Configure stable server-only `CLIENT_DATA_ENCRYPTION_KEY` (32 bytes, base64), `CLIENT_SESSION_SECRET` and `APPOINTMENT_WORKER_SECRET`. Keep a secure recovery copy of the encryption key. Do not replace an existing key after records have been encrypted. These are separate from the Google-token key.
3. Configure real SMTP credentials or `RESEND_API_KEY` plus a verified `MAIL_FROM`. The email-code access screen intentionally remains locked when mail is unavailable; it never falls back to exposing booking details.
4. Run `node --env-file=.env.local scripts/encrypt-legacy-booking-notes.cjs` once, then rerun to confirm zero plaintext notes remain. This is idempotent and does not print client contents.
5. Configure a scheduler to POST to `/api/jobs/appointments` every five minutes with `Authorization: Bearer <APPOINTMENT_WORKER_SECRET>`. Use the Supabase Cron template, replacing its Vault secrets through the owner dashboard. Do not commit real secret values. No paid-plan upgrade is automatic.
6. All staff, including existing administrators, must enroll an authenticator on their next login. Preserve the authenticator setup key in a password manager. Lost-factor recovery is an owner-controlled Supabase Auth operation; there is no public bypass or self-service factor removal.
7. The practice owner controls backup retention and access to Supabase/Vercel. Encryption does not replace restricting those accounts. No clinical information is sent to session replay or application logs. Data export and deletion requests are reviewed, rather than automatically exposing clinical notes or destroying professionally required records.
