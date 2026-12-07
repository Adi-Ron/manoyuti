const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
const { NextRequest } = require("next/server");
const load = require("./helpers/load.cjs");
const id = "11111111-2222-4333-8444-555555555555",
  other = "99999999-2222-4333-8444-555555555555";
const request = (url, body, origin = "https://manoyuti.example") =>
  new NextRequest(`https://manoyuti.example${url}`, {
    method: "POST",
    headers: { origin },
    body: JSON.stringify(body),
  });

test("clinical encryption authenticates the record, resists tampering and uses randomized ciphertext", () => {
  const prior = process.env.CLIENT_DATA_ENCRYPTION_KEY;
  process.env.CLIENT_DATA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  try {
    const { encryptClientData: encrypt, decryptClientData: decrypt } = load(
      "src/lib/client-privacy.ts",
    );
    const secret = "Synthetic confidential note";
    const first = encrypt(secret, `clinical:${id}`),
      second = encrypt(secret, `clinical:${id}`);
    assert.notEqual(first, second);
    assert.ok(!first.includes(secret));
    assert.equal(decrypt(first, `clinical:${id}`).toString(), secret);
    assert.throws(() => decrypt(first, `clinical:${other}`));
    const parts = first.split(".");
    parts[2] = randomBytes(16).toString("base64url");
    assert.throws(() => decrypt(parts.join("."), `clinical:${id}`));
  } finally {
    if (prior === undefined) delete process.env.CLIENT_DATA_ENCRYPTION_KEY;
    else process.env.CLIENT_DATA_ENCRYPTION_KEY = prior;
  }
});
test("private cookies expire, reject tampering and cannot cross purposes or booking identities", async () => {
  const prior = process.env.CLIENT_SESSION_SECRET;
  process.env.CLIENT_SESSION_SECRET = "synthetic-test-secret";
  try {
    const privacy = load("src/lib/client-privacy.ts");
    const signed = privacy.signPrivateValue(
      { booking: id },
      "client-access",
      10,
      10000,
    );
    assert.equal(
      privacy.readPrivateValue(signed, "client-access", 11000).booking,
      id,
    );
    assert.equal(
      privacy.readPrivateValue(signed, "staff-session", 11000),
      null,
    );
    assert.equal(
      privacy.readPrivateValue(signed + "x", "client-access", 11000),
      null,
    );
    assert.equal(
      privacy.readPrivateValue(signed, "client-access", 20000),
      null,
    );
    const jar = new Map();
    const access = load("src/lib/client-access.ts", {
      "next/headers": {
        cookies: async () => ({
          get: (k) => jar.get(k),
          set: (k, v, options) => {
            assert.equal(options.httpOnly, true);
            jar.set(k, { value: v });
          },
        }),
      },
    });
    await access.activateClientBooking(id);
    assert.equal(await access.verifiedClientBooking(id), true);
    assert.equal(await access.verifiedClientBooking(other), false);
  } finally {
    if (prior === undefined) delete process.env.CLIENT_SESSION_SECRET;
    else process.env.CLIENT_SESSION_SECRET = prior;
  }
});
test("working windows, service durations, notice, breaks and Google busy times filter exact slots", async () => {
  const a = load("src/lib/availability.ts"),
    date = "2026-12-14",
    now = Date.parse("2026-12-13T00:00:00+05:30");
  const settings = a.validateAvailability({
    published: true,
    windows: [{ day: 0, start: "09:00", end: "12:00" }],
    notice_hours: 1,
    horizon_days: 30,
    buffer_minutes: 10,
    excluded_dates: [],
  });
  const slots = a.generateSlots(
    settings,
    date,
    "individual",
    [{ start: `${date}T10:00:00+05:30`, end: `${date}T11:00:00+05:30` }],
    now,
  );
  assert.deepEqual(slots, [`${date}T03:30:00.000Z`, `${date}T05:30:00.000Z`]);
  assert.equal(
    a.generateSlots(
      { ...settings, excluded_dates: [date] },
      date,
      "individual",
      [],
      now,
    ).length,
    0,
  );
  assert.throws(
    () =>
      a.validateAvailability({
        ...settings,
        windows: [
          { day: 0, start: "09:00", end: "11:00" },
          { day: 0, start: "10:00", end: "12:00" },
        ],
      }),
    /overlap/,
  );
  assert.throws(() =>
    a.validateAvailability({ ...settings, buffer_minutes: -1 }),
  );
  assert.throws(() =>
    a.generateSlots(settings, "2026-02-30", "individual", [], now),
  );
});
test("Google busy checks discard identity, respect transparent/all-day events and fail closed on provider errors", async () => {
  const original = global.fetch;
  let fail = false;
  try {
    global.fetch = async () => ({
      ok: !fail,
      json: async () => ({
        timeZone: "Asia/Kolkata",
        items: [
          {
            id: "x",
            summary: "PRIVATE TITLE",
            description: "PRIVATE NOTE",
            start: { dateTime: "2026-12-14T09:00:00+05:30" },
            end: { dateTime: "2026-12-14T10:00:00+05:30" },
          },
          {
            id: "transparent",
            transparency: "transparent",
            start: { date: "2026-12-14" },
            end: { date: "2026-12-15" },
          },
          {
            id: "all-day",
            start: { date: "2026-12-15" },
            end: { date: "2026-12-16" },
          },
        ],
      }),
    });
    const a = load("src/lib/availability.ts", {
      "./psychologist-calendar": {
        getPersonalCalendar: async () => ({}),
        personalAccessToken: async () => "token",
      },
    });
    const periods = await a.googleBusyPeriods(
      {},
      id,
      "2026-12-14T00:00:00Z",
      "2026-12-16T00:00:00Z",
    );
    assert.equal(periods.length, 2);
    assert.deepEqual(Object.keys(periods[0]), ["start", "end"]);
    assert.ok(!JSON.stringify(periods).includes("PRIVATE"));
    assert.equal(periods[1].start, "2026-12-14T18:30:00.000Z");
    assert.equal(
      a.calendarMidnight("2026-07-01", "America/Los_Angeles"),
      "2026-07-01T07:00:00.000Z",
    );
    fail = true;
    await assert.rejects(a.googleBusyPeriods({}, id, "a", "b"));
  } finally {
    global.fetch = original;
  }
});
test("email verification responses do not disclose whether an email matches; codes are hashed and delivery is discreet", async () => {
  const prior = process.env.CLIENT_SESSION_SECRET;
  process.env.CLIENT_SESSION_SECRET = "synthetic-test-key";
  let match = true,
    stored,
    mail,
    challenge;
  const jar = new Map();
  const db = {
    from: () => {
      const q = {
        select: () => q,
        eq: () => q,
        maybeSingle: async () => ({
          data: match ? { id, email: "private@example.com" } : null,
        }),
        insert: async (value) => {
          stored = value;
          return { error: null };
        },
      };
      return q;
    },
    rpc: async () => ({ data: null, error: null }),
  };
  const { POST } = load("src/app/api/booking/[id]/access/route.ts", {
    "next/headers": {
      cookies: async () => ({
        get: (k) => jar.get(k),
        set: (k, v, options) => {
          assert.ok(options.httpOnly);
          challenge = v;
          jar.set(k, { value: v });
        },
        delete: (k) => jar.delete(k),
      }),
    },
    "@/lib/supabase/service": { createServiceClient: () => db },
    "@/lib/privacy-audit": {
      rateLimit: async () => {},
      auditAccess: async () => {},
    },
    "@/lib/booking-mail": {
      deliverPrivateEmail: async (...args) => {
        mail = args;
        return { status: "sent" };
      },
    },
  });
  try {
    const found = await POST(
      request(`/api/booking/${id}/access`, {
        action: "request",
        email: "private@example.com",
      }),
      { params: Promise.resolve({ id }) },
    );
    const body = await found.json();
    assert.equal(found.status, 200);
    assert.match(mail[2], /\d{6}/);
    assert.equal(stored.code_hash.length, 64);
    assert.ok(!JSON.stringify(body).includes("private@example.com"));
    assert.ok(!JSON.stringify(body).includes(stored.code_hash));
    assert.ok(challenge);
    match = false;
    mail = null;
    const missing = await POST(
      request(`/api/booking/${id}/access`, {
        action: "request",
        email: "wrong@example.com",
      }),
      { params: Promise.resolve({ id }) },
    );
    assert.deepEqual(await missing.json(), body);
    assert.equal(mail, null);
    assert.equal(
      (
        await POST(
          request(
            `/api/booking/${id}/access`,
            { action: "verify", code: "123456" },
            "https://evil.example",
          ),
          { params: Promise.resolve({ id }) },
        )
      ).status,
      400,
    );
  } finally {
    if (prior === undefined) delete process.env.CLIENT_SESSION_SECRET;
    else process.env.CLIENT_SESSION_SECRET = prior;
  }
});
test("clinical API denies administrators and other psychologists, permits only the currently assigned psychologist", async () => {
  let staff = { role: "admin", user: { id: other } },
    owner = id,
    audits = [];
  const db = {
    from: () => {
      const q = {
        select: () => q,
        eq: (key, value) => {
          if (key === "psychologist_id") owner = value;
          return q;
        },
        maybeSingle: async () => ({
          data: owner === id ? { id, note: null, note_ciphertext: null } : null,
          error: null,
        }),
      };
      return q;
    },
  };
  const { clinicalAccess } = load("src/lib/clinical-access.ts", {
    "./staff": { getStaffUser: async () => staff },
    "./supabase/service": { createServiceClient: () => db },
    "./privacy-audit": { auditAccess: async (...args) => audits.push(args) },
  });
  assert.equal(await clinicalAccess(id, "clinical.read"), null);
  staff = { role: "psychologist", user: { id: other } };
  assert.equal(await clinicalAccess(id, "clinical.read"), null);
  staff.user.id = id;
  assert.ok(await clinicalAccess(id, "clinical.read"));
  assert.deepEqual(
    audits.map((a) => a[4] || "allowed"),
    ["denied", "denied", "allowed"],
  );
  staff = null;
  assert.equal(await clinicalAccess(id, "clinical.read"), null);
});
test("staff security requires MFA, signed session, matching user and a live Auth session", async () => {
  const prior = process.env.CLIENT_SESSION_SECRET;
  process.env.CLIENT_SESSION_SECRET = "synthetic-staff-key";
  let level = "aal1",
    exists = true,
    value;
  const privacy = load("src/lib/client-privacy.ts");
  value = privacy.signPrivateValue({ user: id }, "staff-session", 1800);
  const { staffSessionValid } = load("src/lib/staff-security.ts", {
    "next/headers": { cookies: async () => ({ get: () => ({ value }) }) },
    "./supabase/server": {
      createClient: async () => ({
        auth: {
          mfa: {
            getAuthenticatorAssuranceLevel: async () => ({
              data: { currentLevel: level, nextLevel: level },
            }),
          },
          getSession: async () => ({
            data: {
              session: {
                access_token: `x.${Buffer.from(JSON.stringify({ sub: id, session_id: other })).toString("base64url")}.x`,
              },
            },
          }),
        },
      }),
    },
    "./supabase/service": {
      createServiceClient: () => ({
        rpc: async () => ({ data: exists, error: null }),
      }),
    },
  });
  try {
    assert.equal(await staffSessionValid(id), false);
    level = "aal2";
    assert.equal(await staffSessionValid(id), true);
    exists = false;
    assert.equal(await staffSessionValid(id), false);
    exists = true;
    assert.equal(await staffSessionValid(other), false);
    value = privacy.signPrivateValue({ user: id }, "staff-session", -1);
    assert.equal(await staffSessionValid(id), false);
  } finally {
    if (prior === undefined) delete process.env.CLIENT_SESSION_SECRET;
    else process.env.CLIENT_SESSION_SECRET = prior;
  }
});
test("client management rejects missing verification and cross-booking cookies before database access", async () => {
  let queries = 0;
  const { POST } = load("src/app/api/booking/[id]/manage/route.ts", {
    "@/lib/client-access": { verifiedClientBooking: async () => false },
    "@/lib/supabase/service": {
      createServiceClient: () => {
        queries++;
        throw new Error();
      },
    },
  });
  const r = await POST(
    request(`/api/booking/${id}/manage`, { action: "cancel" }),
    { params: Promise.resolve({ id }) },
  );
  assert.equal(r.status, 403);
  assert.equal(queries, 0);
});
