# Booking care plans and private K6 check-in

Approved scope: extend request-and-confirm booking with single sessions, 1/3/6-month bundles and custom duration/frequency; add an optional K6 check-in and immediate non-diagnostic results. Keep the current palette and support mobile, keyboard and reduced-motion users.

## Booking
- Eligible services: individual therapy, couples therapy and fertility counselling. Assessment and unsure remain single-session requests.
- Bundles default to four sessions per month. Custom plans allow 1–12 months and 1–8 sessions per month. Monthly/quarterly/half-year choices have fixed duration and frequency.
- Individual session bundle rates: ₹1,400, ₹1,300 and ₹1,200 for durations below 3, 3–5 and 6+ months. Couples use twice those rates; fertility uses ₹1,850/₹1,750/₹1,600. Prices are provisional, subject to therapist confirmation. No payment or prepaid entitlement is created.
- Server recomputes every quote from a versioned catalogue. Ignore neither malformed inputs nor unexpected quote fields: reject them. Save the canonical plan snapshot with the booking. Calendar availability reserves only the first session; the remaining schedule is arranged with the therapist.
- Add a nullable `care_plan` JSONB column and a service-role-only atomic bundle reservation wrapper around existing slot reservation. Preserve historical requests, RLS, overlap protection and clinical encryption.
- Check migration readiness on the server. Until installed, single sessions remain available; bundles can be explored as quotes but cannot be submitted. Never silently downgrade or discard a bundle.
- Staff views and the verified client status page display operational plan details, never K6 answers.

## K6
- Separate `/wellbeing-check` page, linked from booking in a new tab so booking entries survive. No account, name, date of birth or contact details requested.
- Preserve the six core questions and past-30-days timeframe from the supplied K6+ PDF. Use 4=all of the time through 0=none, summed to 0–24. Require all six answers; never impute missing answers. Optional PDF follow-ups are unscored and validate days as a combined maximum of 30.
- Results show the score, explanation, limitations and appropriate next steps. Scores 13+ receive careful higher-distress wording; lower scores do not imply absence of a condition or need for support. Screening is never a diagnosis or a crisis assessment and never selects a commercial plan.
- Answers/results live only in React memory. No database, API, cookies, storage, analytics, URLs or emails receive them. Offer a user-triggered local result download, review and clear/restart.
- Cite Kessler et al. (2003), the author’s copyright and source/scoring links. The scale author permits free use with attribution.

## Delivery and checks
Implement pricing/validation, SQL, staff/status plumbing, selector and optional check-in; verify quote tampering, idempotency, atomic slot conflicts, RLS and the readiness fallback in tests. Verify K6 boundary scores, missing answers, impact-day validation and no outbound result submission. Build and inspect desktop/phone layouts and keyboard controls. Stage on Vercel, verify then publish. Supply migration SQL to Adi; activation waits for the migration, with no new secrets required.
