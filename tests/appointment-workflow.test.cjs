const { test } = require("node:test");
const assert = require("node:assert/strict");
const load = require("./helpers/load.cjs");
const id = "11111111-2222-4333-8444-555555555555",
  other = "99999999-2222-4333-8444-555555555555";
const validation = load("src/lib/appointment-validation.ts");
function database(overrides = {}) {
  const state = {
    row: {
      id,
      name: "Private client",
      email: "private@example.com",
      psychologist_id: id,
      format: "Online (video)",
      service_type: "individual",
      status: "pending",
      scheduled_at: null,
      scheduled_end: null,
      google_event_id: null,
      calendar_consent: false,
      revision: 1,
      updated_at: "2026-01-01",
      confirmation_sending_at: null,
      confirmation_sent_at: null,
      ...overrides,
    },
    conflict: false,
    queues: 0,
  };
  const db = {
    from: () => {
      let patch = null;
      const filters = [];
      const q = {
        select: () => q,
        eq: (k, v) => {
          filters.push((r) => r[k] === v);
          return q;
        },
        is: (k, v) => {
          filters.push((r) => (r[k] ?? null) === v);
          return q;
        },
        update: (p) => {
          patch = p;
          return q;
        },
        maybeSingle: async () => {
          if (!state.row || !filters.every((f) => f(state.row)))
            return { data: null, error: null };
          if (patch) {
            if (state.conflict && patch.scheduled_at)
              return { data: null, error: { code: "23P01" } };
            if (patch.status === "confirmed") state.queues++;
            Object.assign(state.row, patch);
          }
          return { data: { ...state.row }, error: null };
        },
        then: (resolve) => q.maybeSingle().then(resolve),
      };
      return q;
    },
  };
  return { db, state };
}
const details = () => ({
  date: "2099-11-30",
  time: "10:30",
  location: "https://meet.google.com/manual-room",
  autoMeet: false,
});
function workflow(extra = {}) {
  return load("src/lib/booking-confirmation.ts", {
    "./appointment-validation": validation,
    "./psychologists": {
      assignedPsychologist: async () => ({
        id,
        email: "psychologist@example.com",
        is_active: true,
        onboarding_completed_at: "2026-01-01",
      }),
    },
    "./psychologist-calendar": {
      getPersonalCalendar: async () => null,
      personalCalendarConfigured: () => true,
      personalAccessToken: async () => "test-token",
    },
    "./google-meet": {
      googleEventId: () => "synthetic-stable-event-id",
      isGoogleMeetConfigured: () => true,
      createGoogleMeet: async () => ({
        meetLink: "https://meet.google.com/test-room",
        eventId: "event",
      }),
    },
    "./availability": {
      SESSION_MINUTES: { individual: 50 },
      googleBusyPeriods: async () => [],
      overlaps: () => false,
    },
    ...extra,
  });
}
test("concurrent confirmations claim once and approve without depending on an email provider", async () => {
  const { db, state } = database(),
    { confirmBooking } = workflow();
  const results = await Promise.allSettled([
    confirmBooking(db, id, details(), id),
    confirmBooking(db, id, details(), id),
  ]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(state.row.status, "confirmed");
  assert.equal(state.queues, 1);
  assert.equal(state.row.confirmation_sent_at, null);
  assert.equal(state.row.confirmation_sending_at, null);
  assert.equal(
    results.find((r) => r.status === "fulfilled").value.notification,
    "queued",
  );
  assert.equal((await confirmBooking(db, id, details(), id)).alreadySent, true);
  assert.equal(state.queues, 1);
});
test("ownership, cancelled appointments, invalid times and local overlap are rejected before external effects", async () => {
  const { db, state } = database(),
    { confirmBooking } = workflow();
  await assert.rejects(
    confirmBooking(db, id, details(), other),
    (e) => e.status === 404,
  );
  state.conflict = true;
  await assert.rejects(
    confirmBooking(db, id, details(), id),
    (e) => e.status === 409 && /overlaps/.test(e.message),
  );
  state.conflict = false;
  await assert.rejects(
    confirmBooking(db, id, { ...details(), date: "2099-02-30" }, id),
    validation.AppointmentValidationError,
  );
  state.row.status = "cancelled";
  await assert.rejects(
    confirmBooking(db, id, details(), id),
    (e) => e.status === 409,
  );
  assert.equal(state.queues, 0);
});
test("Google conflicts fail closed and Google invitations omit client identity unless consented", async () => {
  let event;
  const base = {
    "./psychologist-calendar": {
      getPersonalCalendar: async () => ({}),
      personalCalendarConfigured: () => true,
      personalAccessToken: async () => "private-token",
    },
    "./google-meet": {
      googleEventId: () => "synthetic-stable-event-id",
      isGoogleMeetConfigured: () => true,
      createGoogleMeet: async (value, token) => {
        event = value;
        assert.equal(token, "private-token");
        return {
          meetLink: "https://meet.google.com/test-room",
          eventId: "event",
        };
      },
    },
  };
  let current = database();
  await workflow(base).confirmBooking(
    current.db,
    id,
    { ...details(), autoMeet: true },
    id,
  );
  assert.equal(event.summary, "Appointment");
  assert.ok(!JSON.stringify(event).includes("Private client"));
  assert.deepEqual(event.attendeeEmails, []);
  assert.equal(current.state.row.google_event_id, "event");
  current = database({ calendar_consent: true });
  await workflow(base).confirmBooking(
    current.db,
    id,
    { ...details(), autoMeet: true },
    id,
  );
  assert.deepEqual(event.attendeeEmails, ["private@example.com"]);
  current = database();
  await assert.rejects(
    workflow({
      ...base,
      "./availability": {
        SESSION_MINUTES: { individual: 50 },
        googleBusyPeriods: async () => [{ start: "busy" }],
        overlaps: () => true,
      },
    }).confirmBooking(current.db, id, details(), id),
    (e) => e.status === 409,
  );
  assert.equal(current.state.row.scheduled_at, null);
  current = database();
  await assert.rejects(
    workflow({
      ...base,
      "./availability": {
        SESSION_MINUTES: { individual: 50 },
        googleBusyPeriods: async () => {
          throw new Error("Google unavailable");
        },
        overlaps: () => false,
      },
    }).confirmBooking(current.db, id, details(), id),
  );
  assert.equal(current.state.row.scheduled_at, null);
});
test("Google failure releases the claim but preserves the reserved time for a safe retry", async () => {
  const { db, state } = database();
  const { confirmBooking } = workflow({
    "./psychologist-calendar": {
      getPersonalCalendar: async () => ({}),
      personalCalendarConfigured: () => true,
      personalAccessToken: async () => "token",
    },
    "./google-meet": {
      isGoogleMeetConfigured: () => true,
      createGoogleMeet: async () => {
        throw new Error("not exposed");
      },
      googleEventId: () => "synthetic-stable-event-id",
    },
  });
  await assert.rejects(
    confirmBooking(db, id, { ...details(), autoMeet: true }, id),
    (e) => e.status === 503,
  );
  assert.equal(state.row.status, "pending");
  assert.equal(state.row.confirmation_sending_at, null);
  assert.ok(state.row.scheduled_at);
  assert.equal(state.queues, 0);
});
test("interrupted confirmation can be recovered at the same time, while active leases and time changes are rejected", async () => {
  const original = "2099-11-30T05:00:00.000Z";
  let current = database({
    scheduled_at: original,
    confirmation_sending_at: new Date(Date.now() - 600000).toISOString(),
  });
  await workflow().confirmBooking(current.db, id, details(), id);
  assert.equal(current.state.row.status, "confirmed");
  current = database({
    scheduled_at: original,
    confirmation_sending_at: new Date().toISOString(),
  });
  await assert.rejects(
    workflow().confirmBooking(current.db, id, details(), id),
    (e) => e.status === 409,
  );
  current = database({
    scheduled_at: original,
    confirmation_sending_at: new Date(Date.now() - 600000).toISOString(),
  });
  await assert.rejects(
    workflow().confirmBooking(
      current.db,
      id,
      { ...details(), time: "11:30" },
      id,
    ),
    (e) => e.status === 409,
  );
});

test("confirmation endpoint rejects cross-origin and unauthenticated requests before touching a booking", async () => {
  let staff = null,
    calls = 0;
  const { POST } = load("src/app/api/admin/bookings/[id]/confirm/route.ts", {
    "@/lib/staff": { getStaffUser: async () => staff },
    "@/lib/supabase/service": { createServiceClient: () => ({}) },
    "@/lib/privacy-audit": { auditAccess: async () => {} },
    "@/lib/booking-confirmation": {
      ConfirmationError: workflow().ConfirmationError,
      confirmBooking: async () => {
        calls++;
        return { success: true };
      },
    },
  });
  const send = (origin) =>
    POST(
      new Request(`https://manoyuti.example/api/admin/bookings/${id}/confirm`, {
        method: "POST",
        headers: { origin },
        body: JSON.stringify(details()),
      }),
      { params: { id } },
    );
  assert.equal((await send("https://attacker.example")).status, 403);
  assert.equal((await send("https://manoyuti.example")).status, 401);
  staff = { role: "psychologist", onboardingComplete: false, user: { id } };
  assert.equal((await send("https://manoyuti.example")).status, 403);
  staff.onboardingComplete = true;
  assert.equal((await send("https://manoyuti.example")).status, 200);
  assert.equal(calls, 1);
});
