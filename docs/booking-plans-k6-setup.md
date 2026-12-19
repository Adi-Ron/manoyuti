# Activate care-plan requests

The website can be deployed before the database update. Single-session requests and the K6 check-in work independently. Until setup is complete, clients can explore care-plan quotes, but can request a bundle by email. Online bundle submission activates after the migration.

## Adi: one SQL file
1. Open the **Manoyuti** Supabase project (`bxuukcutxqhqmgpbsgwu`), then **SQL Editor → New query**.
2. Run the entire file `supabase/migrations/20261219165514_booking_care_plans.sql`.
3. Confirm it completes successfully, then refresh `/booking/`.

No new environment variables, secrets or redeployment are required. The booking page checks readiness automatically. You can verify setup in SQL:

```sql
select public.care_plan_booking_ready(); -- true
```

The SQL is additive and can be rerun. It preserves existing bookings and clinical notes, adds the nullable `care_plan` quote snapshot, validates prices, and creates a service-role-only atomic wrapper for reserving the first appointment. Existing public/authenticated table restrictions stay in force.

## What is being booked
Clients request a plan and its first session; the psychologist confirms the provisional plan, fee and remaining schedule. This does not process payment, create prepaid credits or reserve every future appointment automatically.

Individual therapy examples: 1 month / 4 sessions / ₹5,600; 3 months / 12 sessions / ₹15,600; 6 months / 24 sessions / ₹28,800. Custom plans allow 1–12 months and 1–8 sessions per month. Couples and fertility counselling have their own provisional rates. Assessment and unsure remain single-session services. Rates are versioned in `src/lib/care-plans.ts` and checked in SQL; changing rates requires coordinated server/UI and SQL changes.

Selected plans appear in admin/assigned-psychologist booking details and on the client's verified booking-status page. Confirmation of the first appointment is distinct from agreeing the entire care plan. There is no automatic payment or long-term commitment on submission.

## Private K6 check-in
`/wellbeing-check/` offers the six core questions and optional K6+ context. Only the core six contribute to the 0–24 score. Missing answers never become zero. Results are screening information, not diagnoses; no plan is recommended from a score.

No database migration or secret is needed for the check-in. Answers/results stay in component memory, are cleared on page exit/restore/reload, and are never attached to a booking, sent by email, placed in URLs, logged or stored in browser storage. A visitor can explicitly download a formatted PDF to their own device, review answers or clear everything.

Attribution and scoring sources: https://rckessler.scholars.harvard.edu/k10-and-k6-scales and https://www.hcp.med.harvard.edu/ncs/ftpdir/k6/Scoring_FAQs_K6_K10.pdf.
