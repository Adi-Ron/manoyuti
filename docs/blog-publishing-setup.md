# Activate the Manoyuti writing room

The implementation is on `codex/blog-publishing`, based on the previously prepared confidentiality/scheduling work. It is not yet activated in production. The homepage design is unchanged.

## 1. Apply the database migrations

In the owning Supabase project's SQL Editor, apply pending migrations in order. Do not rerun migrations already recorded as applied:

1. `20261204070238_psychologist_accounts.sql` — existing psychologist accounts.
2. `20261206050038_psychologist_onboarding_calendar.sql` — existing onboarding/calendar.
3. `20261207075543_confidential_scheduling.sql` — staff MFA/session checks, audit and shared rate limiting used by the writing room.
4. **`20261207102645_blog_publishing.sql`** — new editorial memberships, drafts, immutable versions, URL redirects, private images and publishing functions.

The new migration creates separate editorial tables. It does not delete bookings, alter clinical records, or modify the old `blog_posts` table. Public browser roles cannot read the editorial tables or call their publishing functions directly. Only the authenticated application server can do so after checking the signed-in user's role and ownership.

Read-only checks on 7 December 2026 returned `PGRST205` for `privacy_audit`, `blog_editors` and `journal_posts`: those schemas were not yet available in the configured project. SQL was verified in local PostgreSQL tests, including running it after the existing migrations.

If an earlier copy failed with `valid_appointment_range`, fetch the updated confidentiality SQL and rerun the complete transaction in a fresh query. The corrected file fills existing appointment end times before installing the range and plaintext-note checks. It preserves existing appointment start times, statuses and notes. When the complete original transaction fails, its schema changes roll back; no standalone `UPDATE` or table deletion is needed. Existing overlapping appointments still stop the migration for explicit review.

## 2. Prepare the existing articles

Keep the existing local Supabase URL/service key in `.env.local`; never commit it. First verify conversion without writing to the database:

```powershell
node scripts/import-journal.cjs
```

Find the administrator's Auth UUID in Supabase Auth, or with:

```sql
select id from public.profiles where role = 'admin';
```

Then run this locally, replacing the placeholder UUID:

```powershell
node scripts/import-journal.cjs --apply --owner=<administrator-auth-uuid>
```

This is idempotent and imports the six original articles as **private drafts**. Their original public text, bylines, audio and URLs remain unchanged until the administrator explicitly publishes a CMS version. No dates, credentials or citations are invented. The PCOS article retains its existing Ira Tiwari byline; the other five retain Isha Tiwari.

## 3. Configure and deploy

The writing room needs the existing `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, server-only `SUPABASE_SERVICE_ROLE_KEY`, `ADMIN_EMAIL`, and the existing staff-session/MFA setup described in `docs/confidential-scheduling.md`.

Set `NEXT_PUBLIC_SITE_URL` to the actual HTTPS production domain so canonical, sitemap, feed and sharing URLs use the correct host. Set the new server-only **nonsecret** flag `BLOG_PUBLISHING_ENABLED=true` only when the migrations/import have been verified, and deploy this branch through the normal reviewed merge. A deployment is needed once to activate the feature. Later publishing, updating or unpublishing articles uses live database reads and requires no redeployment.

No new AI API key, SMTP credential, Google credential or encryption key is required specifically for the blog feature. The prior confidentiality/scheduling release has its own still-pending setup; do not confuse its email/calendar dependencies with publishing. Do not transfer previously blocked secrets without the owner's explicit authorization.

## 4. Create and use an editor account

1. Administrator signs in, opens **People → Journal editors**, and enters the author's name, login email and an initial password of at least 12 characters.
2. Share the initial password privately. The writer signs in at **`/editor/login`** and enrolls/verifies an authenticator app. Their session is checked again after 30 minutes.
3. The writer fills in **Author profile** and can change their password under **Account**. Login email is private; the public profile contains only their name, qualifications, bio, optional photo and professional link.
4. Open **Articles → New article**, write the article, add its excerpt and search description, and use **Save draft** and **Preview**.
5. Add useful context where appropriate: summary, takeaways, questions/answers, sources, intended audience and geographic relevance. Supply meaningful alt text for uploaded images.
6. Select **Publish article**. Readers see that immutable version. Later edits remain private until **Publish update** is selected. **Unpublish** withdraws the public article; **Version history** can preview or restore a saved version as a private draft.

Administrators can manage all editorial posts and deactivate editors. Editors can access only their own drafts and have no access to client records, bookings, messages or psychologist calendars. Deactivating an editor stops access immediately but does not silently delete their published articles; the administrator can review/unpublish them.

## Verification and remaining live check

Local tests cover database permissions, owner isolation, deactivation, atomic snapshots, revision conflicts, original URL reservations, redirects, unpublish/restore, private media withdrawal, safe content/links, JSON-LD escaping and published metadata. Existing booking/confidentiality tests remain in the suite. The dependency audit and production build are also checked.

Desktop/mobile layout previews use synthetic article data. The editor account → MFA → profile → image upload → save → preview → publish → anonymous article → edit draft → republish → unpublish flow must additionally be checked against the real Supabase project **after the owner applies the SQL**. No real client records are needed for that check. Until activation, the original six public articles remain the fallback and the writing room clearly reports that publication is awaiting launch setup.

Public images are intentionally served without a shared image optimizer cache so future requests stop working after withdrawal. Already downloaded images, third-party caches and search engine copies cannot be recalled. Search descriptions, sources and structured data support discovery but do not guarantee rankings or AI citations.
