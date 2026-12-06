# Psychologist onboarding and personal calendars

## Rollout prerequisites

1. Run the full contents of `supabase/migrations/20261206050038_psychologist_onboarding_calendar.sql` in **Manoyuti's existing Supabase SQL Editor**. It extends the existing psychologist table, adds a private photo bucket and a server-only calendar connection table. It does not remove bookings or accounts.
2. Keep the existing `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` available server-side. They must belong to a **Web application** OAuth client with Google Calendar API enabled. Register this exact authorized redirect URI in Google Cloud Console:
   `https://manoyuti.vercel.app/api/staff/google/callback`
   For local testing, register the corresponding localhost callback and set `NEXT_PUBLIC_SITE_URL` to that same local origin.
3. Set `CALENDAR_TOKEN_ENCRYPTION_KEY` to one stable, random 32-byte key encoded as base64, server-side only. Do not put it in SQL, browser code or Git. The deployment setup helper configures it without printing it. Changing it later requires affected psychologists to reconnect Google.
4. Configure the OAuth consent screen for `openid`, `email` and `https://www.googleapis.com/auth/calendar.events.owned`. Google test-mode accounts must be allowed as test users. A public rollout may require Google's app verification. Each psychologist grants their own access through **Calendar → Connect Google Calendar**; the shared practice refresh token is not used for their personal calendar.
5. Deploy this branch only after the migration succeeds, then verify onboarding and a photo upload using a disposable account. A live Google account consent round trip still needs an account owner to authorize Google access.

## User flow

- New psychologists sign in through `/admin/login`. Incomplete accounts go to `/admin/onboarding`, including direct attempts to open bookings, profile, account or calendar pages. Session-management APIs also reject incomplete accounts.
- Step 1 collects full name, contact email, age (18–100), specialisation, experience band, picture and a short bio. Details and the picture are saved on the server. Partially completed setup resumes at the appropriate step on the next login.
- Step 2 offers **Change password and finish** or **Keep current password and finish**. The completion timestamp is written only after a valid profile and picture exist. A password change updates only the authenticated user's Supabase Auth account.
- Completed users go directly to their workspace on later logins. They can edit their information under **My profile** and change their password under **Account**.
- The email in the profile is a private contact email. The verified sign-in email remains the administrator-created address. Editing the contact email does not silently change account ownership or notification destinations.
- New or existing psychologists with no completion timestamp must finish setup once before appearing in booking choices. Public choices show their name, picture, specialisation, experience and bio; age, login email, contact email and calendar credentials are not public.

## Calendar behavior

- Each psychologist sees their own confirmed Manoyuti sessions and their connected primary Google Calendar. Google events refresh on opening the page, changing month, pressing Refresh and every 60 seconds while the page is visible.
- The administrator sees confirmed sessions across the practice, but cannot read a psychologist's private Google events through this feature.
- Automatic Meet creation for an assigned booking uses that psychologist's connected Google token and primary calendar. A missing connection requires connecting Google or pasting a meeting link. It never silently uses the practice account instead.
- Unassigned practice bookings retain the existing practice Google integration. Adi's calendar invitation behavior is preserved: Google sends invitations to the client and psychologist even when the separate Manoyuti SMTP email is off.
- Meeting creation has a deterministic event ID, so retries recover the same event instead of creating duplicate invitations. Newly created event IDs are saved on the booking to avoid duplicating the same event in the dashboard calendar.
- Calendar disconnection removes the local encrypted credential and attempts to revoke Google authorization. Existing Google events and confirmed appointments are not deleted. If Google is unavailable, the dashboard still shows saved Manoyuti sessions and explains that external events could not sync.

## Data protection and validation

- Profile and calendar APIs resolve the psychologist ID from the authenticated session. Client-supplied IDs, access roles and completion timestamps are ignored.
- Calendar refresh tokens use AES-256-GCM encryption; OAuth uses a short-lived encrypted HttpOnly state cookie, user binding and PKCE. Tokens are never returned to the browser.
- Photo uploads accept a still JPEG, PNG or WebP up to 3 MB, bound the decoded pixel count, strip metadata and re-encode to WebP. Files stay in a private bucket. Server routes return only the appropriate profile picture, never arbitrary storage objects.
- The SQL retains server-only access to psychologist details and connection credentials and restricts direct client access to the photo bucket, even when broader project storage policies exist.
- The new image dependency is pinned. The production dependency audit reports existing Next.js/PostCSS advisories requiring a separate framework-upgrade review; it reports no advisory for Sharp.

## Verification

`node --test tests/*.test.cjs` and `npm run build` pass. The suite covers onboarding access, validation, profile ownership, optional password completion, image validation and metadata removal, encrypted credentials, OAuth state/user binding, event pagination, safe Meet links, personal calendar isolation and idempotent meeting retries, plus the existing booking and admin tests.

After the SQL update, perform an integration check with disposable accounts: onboarding must be required before approval; finish with and without a password change; sign in again and confirm onboarding is skipped; edit the profile and upload a replacement picture; connect a real Google account and compare the calendar and Meet event with Google. No real Google account or calendar authorization is implied by the mocked provider tests.
