const { test } = require("node:test");
const assert = require("node:assert/strict");
const load = require("./helpers/load.cjs");
const id = "11111111-2222-4333-8444-555555555555";
function store() {
  const booking = {
    id,
    email: "private@example.com",
    status: "confirmed",
    service_type: "individual",
    scheduled_at: new Date(Date.now() + 48 * 3600000).toISOString(),
    session_location: "https://meet.google.com/synthetic",
    revision: 1,
    psychologist_id: id,
  };
  const jobs = [];
  const db = {
    rpc: async (_name, { p_limit }) => ({
      data: jobs
        .filter((j) => j.state === "pending")
        .slice(0, p_limit)
        .map((j) => {
          j.state = "sending";
          j.claim_id = j.id + "-claim";
          return { ...j };
        }),
      error: null,
    }),
    from: (table) => {
      let patch;
      const filters = [];
      const rows = table === "booking_requests" ? [booking] : jobs;
      const q = {
        select: () => q,
        eq: (k, v) => {
          filters.push((r) => r[k] === v);
          return q;
        },
        lt: (k, v) => {
          filters.push((r) => r[k] != null && r[k] < v);
          return q;
        },
        update: (p) => {
          patch = p;
          return q;
        },
        maybeSingle: async () => {
          const row = rows.find((r) => filters.every((f) => f(r)));
          if (patch && row) Object.assign(row, patch);
          return { data: row ? { ...row } : null, error: null };
        },
        then: (resolve) => {
          const matches = rows.filter((r) => filters.every((f) => f(r)));
          if (patch) matches.forEach((r) => Object.assign(r, patch));
          return Promise.resolve({
            data: matches.map((r) => ({ ...r })),
            error: null,
          }).then(resolve);
        },
      };
      return q;
    },
  };
  return {
    db,
    booking,
    jobs,
    add: (kind, revision = 1) =>
      jobs.push({
        id: `job-${jobs.length}`,
        kind,
        booking_id: id,
        revision,
        state: "pending",
        due_at: new Date(0).toISOString(),
        claimed_at: null,
        event_id: kind.startsWith("google") ? "synthetic-event" : null,
      }),
  };
}
function processor(options = {}) {
  let mails = [];
  let outcome = "sent",
    configured = true,
    googleFailure = false;
  const { processAppointmentJobs } = load("src/lib/appointment-jobs.ts", {
    "./psychologists": {
      assignedPsychologist: async () => ({ email: "assigned@example.com" }),
    },
    "./booking-mail": {
      isBookingMailConfigured: () => configured,
      deliverPrivateEmail: async (...args) => {
        mails.push(args);
        return { status: outcome };
      },
    },
    "./booking-status": {
      bookingStatusUrl: () => `https://manoyuti.example/booking/status/${id}`,
    },
    "./psychologist-calendar": { personalAccessToken: async () => "token" },
    "./google-meet": {
      cancelGoogleEvent: async () => {
        if (googleFailure) throw new Error();
      },
      rescheduleGoogleEvent: async () => {
        if (googleFailure) throw new Error();
      },
    },
    "./availability": {
      SESSION_MINUTES: { individual: 50 },
      googleBusyPeriods: async () => [],
      overlaps: () => false,
    },
    ...options,
  });
  return {
    run: processAppointmentJobs,
    mails,
    set: (values) => {
      if ("outcome" in values) outcome = values.outcome;
      if ("configured" in values) configured = values.configured;
      if ("googleFailure" in values) googleFailure = values.googleFailure;
    },
  };
}
test("workers send discreet confirmation/reminder once and mark email acceptance honestly", async () => {
  const s = store();
  s.add("confirmation");
  s.add("reminder");
  const p = processor();
  await Promise.all([p.run(s.db), p.run(s.db)]);
  assert.equal(p.mails.length, 2);
  assert.ok(p.mails[0][2].includes(s.booking.session_location));
  assert.ok(!p.mails[0][2].includes("individual"));
  assert.ok(s.booking.confirmation_sent_at);
  assert.ok(s.jobs.every((j) => j.state === "sent"));
  await p.run(s.db);
  assert.equal(p.mails.length, 2);
});
test("cancelled/superseded appointments never receive a stale confirmation or reminder", async () => {
  const s = store();
  s.add("confirmation");
  s.add("reminder");
  s.booking.status = "cancelled";
  s.add("cancellation");
  const p = processor();
  await p.run(s.db);
  assert.equal(p.mails.length, 1);
  assert.equal(p.mails[0][1], "Your appointment is cancelled");
  assert.equal(s.jobs[0].state, "obsolete");
  assert.equal(s.jobs[1].state, "obsolete");
});
test("uncertain sends require review and are never automatically retried; unavailable mail resumes after setup", async () => {
  const s = store();
  s.add("confirmation");
  const p = processor();
  p.set({ outcome: "failed" });
  await p.run(s.db);
  assert.equal(s.jobs[0].state, "review");
  await p.run(s.db);
  assert.equal(p.mails.length, 1);
  assert.equal(s.booking.confirmation_sent_at, undefined);
  s.add("reminder");
  p.set({ configured: false });
  await p.run(s.db);
  assert.equal(s.jobs[1].state, "unavailable");
  p.set({ configured: true, outcome: "sent" });
  await p.run(s.db);
  assert.equal(s.jobs[1].state, "sent");
  assert.equal(p.mails.length, 2);
});
test("a failed Google reschedule holds related email for review rather than sending misleading meeting details", async () => {
  const s = store();
  s.add("google_reschedule");
  s.add("confirmation");
  const p = processor();
  p.set({ googleFailure: true });
  await p.run(s.db);
  assert.equal(s.jobs[0].state, "review");
  assert.equal(s.jobs[1].state, "review");
  assert.equal(p.mails.length, 0);
});
test("worker endpoint denies calls without its server-only secret", async () => {
  const previous = process.env.APPOINTMENT_WORKER_SECRET;
  process.env.APPOINTMENT_WORKER_SECRET = "synthetic-worker-key";
  let calls = 0;
  const { POST } = load("src/app/api/jobs/appointments/route.ts", {
    "@/lib/supabase/service": { createServiceClient: () => ({}) },
    "@/lib/appointment-jobs": {
      processAppointmentJobs: async () => {
        calls++;
        return { sent: 0 };
      },
    },
  });
  try {
    assert.equal(
      (
        await POST(
          new Request("https://manoyuti.example/api/jobs/appointments", {
            method: "POST",
          }),
        )
      ).status,
      401,
    );
    assert.equal(calls, 0);
    assert.equal(
      (
        await POST(
          new Request("https://manoyuti.example/api/jobs/appointments", {
            method: "POST",
            headers: { authorization: "Bearer synthetic-worker-key" },
          }),
        )
      ).status,
      200,
    );
    assert.equal(calls, 1);
  } finally {
    if (previous === undefined) delete process.env.APPOINTMENT_WORKER_SECRET;
    else process.env.APPOINTMENT_WORKER_SECRET = previous;
  }
});
