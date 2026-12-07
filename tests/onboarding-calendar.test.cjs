const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");
const crypto = require("node:crypto");
const { NextRequest } = require("next/server");
function load(relative, replacements = {}, cache = new Map()) {
  const file = path.resolve(__dirname, relative);
  if (cache.has(file)) return cache.get(file).exports;
  const mod = new Module(file, module);
  cache.set(file, mod);
  mod.paths = module.paths;
  const original = mod.require.bind(mod);
  mod.require = (name) => {
    if (Object.hasOwn(replacements, name)) return replacements[name];
    if (name === "@/lib/privacy-audit") return { auditAccess: async () => {} };
    const local = name.startsWith("@/")
      ? path.resolve(__dirname, "../src", name.slice(2) + ".ts")
      : name.startsWith("./")
        ? path.resolve(path.dirname(file), name + ".ts")
        : null;
    return local && fs.existsSync(local)
      ? load(local, replacements, cache)
      : original(name);
  };
  mod._compile(
    ts.transpileModule(fs.readFileSync(file, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2020,
        esModuleInterop: true,
      },
    }).outputText,
    file,
  );
  return mod.exports;
}
const id = "11111111-2222-4333-8444-555555555555",
  other = "99999999-2222-4333-8444-555555555555";
const profile = {
  id,
  email: "psychologist@example.com",
  full_name: "Test Psychologist",
  contact_email: "contact@example.com",
  age: 30,
  specialisation: "Counselling psychology",
  experience_band: "4_7",
  bio: "I offer thoughtful support for people navigating changes.",
  photo_path: `${id}/${other}.webp`,
  is_active: true,
  onboarding_completed_at: null,
};
const staff = {
  role: "psychologist",
  user: { id },
  email: profile.email,
  psychologist: profile,
  onboardingComplete: false,
};
const request = (
  route,
  body = {},
  method = "POST",
  origin = "https://manoyuti.example",
) =>
  new NextRequest(`https://manoyuti.example${route}`, {
    method,
    headers: { origin },
    body: method === "GET" ? undefined : JSON.stringify(body),
  });
function fakeDb() {
  const calls = { patches: [], filters: [] };
  const db = {
    from: () => {
      const q = {
        update: (value) => {
          calls.patches.push(value);
          return q;
        },
        eq: (...args) => {
          calls.filters.push(args);
          return q;
        },
        is: (...args) => {
          calls.filters.push(args);
          return q;
        },
        select: () => q,
        maybeSingle: async () => ({
          data: { ...profile, ...calls.patches.at(-1) },
          error: null,
        }),
      };
      return q;
    },
  };
  return { db, calls };
}
test("profile fields are validated, private fields stay separate, and access fields are never accepted", () => {
  const { validateProfile, hasCompleteProfile } = load(
    "../src/lib/psychologist-profile.ts",
  );
  const saved = validateProfile({
    ...profile,
    id: other,
    role: "admin",
    onboarding_completed_at: "now",
    photo_path: "another-user/photo.webp",
  });
  assert.equal(saved.id, undefined);
  assert.equal(saved.role, undefined);
  assert.equal(saved.photo_path, undefined);
  assert.equal(saved.onboarding_completed_at, undefined);
  for (const patch of [
    { age: 17 },
    { age: 101 },
    { age: 30.5 },
    { age: "30" },
    { contact_email: "invalid" },
    { experience_band: "100" },
    { specialisation: "" },
    { bio: "short" },
  ])
    assert.throws(() => validateProfile({ ...profile, ...patch }));
  assert.equal(hasCompleteProfile(profile), true);
  assert.equal(
    hasCompleteProfile({ ...profile, photo_path: `${other}/${id}.webp` }),
    false,
  );
});
test("onboarding API access permits setup but blocks pending accounts from calendar/dashboard actions", async () => {
  let current = staff;
  const { psychologistAccess } = load("../src/lib/staff-access.ts", {
    "./staff": { getStaffUser: async () => current },
  });
  assert.equal((await psychologistAccess()).error.status, 403);
  assert.equal((await psychologistAccess(true)).staff.user.id, id);
  current = { ...staff, onboardingComplete: true };
  assert.equal((await psychologistAccess()).error, null);
  current = { ...staff, role: "admin" };
  assert.equal((await psychologistAccess(true)).error.status, 403);
  current = null;
  assert.equal((await psychologistAccess(true)).error.status, 403);
});
test("profile edits are authenticated, origin-checked and scoped to the signed-in psychologist", async () => {
  const { db, calls } = fakeDb();
  const { PATCH } = load("../src/app/api/staff/profile/route.ts", {
    "@/lib/staff-access": {
      psychologistAccess: async () => ({ error: null, staff }),
    },
    "@/lib/supabase/service": { createServiceClient: () => db },
  });
  assert.equal(
    (
      await PATCH(
        request(
          "/api/staff/profile",
          profile,
          "PATCH",
          "https://attacker.example",
        ),
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await PATCH(
        request("/api/staff/profile", { ...profile, age: 0 }, "PATCH"),
      )
    ).status,
    400,
  );
  assert.equal(
    (
      await PATCH(
        request(
          "/api/staff/profile",
          {
            ...profile,
            id: other,
            role: "admin",
            onboarding_completed_at: "now",
          },
          "PATCH",
        ),
      )
    ).status,
    200,
  );
  assert.ok(calls.filters.some(([key, value]) => key === "id" && value === id));
  assert.equal(calls.patches[0].role, undefined);
  assert.equal(calls.patches[0].onboarding_completed_at, undefined);
  assert.equal(calls.patches[0].email, undefined);
});
test("setup completes once with an optional password change, never with an incomplete profile", async () => {
  const { db, calls } = fakeDb();
  let current = staff;
  let passwordChanges = 0;
  let authFails = false;
  const { POST } = load("../src/app/api/staff/onboarding/complete/route.ts", {
    "@/lib/staff-access": {
      psychologistAccess: async () => ({ error: null, staff: current }),
    },
    "@/lib/supabase/service": { createServiceClient: () => db },
    "@/lib/supabase/server": {
      createClient: () => ({
        auth: {
          updateUser: async () => {
            passwordChanges++;
            return { error: authFails ? {} : null };
          },
        },
      }),
    },
  });
  current = { ...staff, psychologist: { ...profile, photo_path: null } };
  assert.equal(
    (await POST(request("/api/staff/onboarding/complete"))).status,
    400,
  );
  assert.equal(calls.patches.length, 0);
  current = staff;
  assert.equal(
    (
      await POST(
        request("/api/staff/onboarding/complete", { password: "short" }),
      )
    ).status,
    400,
  );
  assert.equal(
    (await POST(request("/api/staff/onboarding/complete"))).status,
    200,
  );
  assert.equal(passwordChanges, 0);
  assert.ok(calls.patches[0].onboarding_completed_at);
  authFails = true;
  assert.equal(
    (
      await POST(
        request("/api/staff/onboarding/complete", {
          password: "new-secure-test-password",
        }),
      )
    ).status,
    400,
  );
  assert.equal(calls.patches.length, 1);
  authFails = false;
  assert.equal(
    (
      await POST(
        request("/api/staff/onboarding/complete", {
          password: "new-secure-test-password",
        }),
      )
    ).status,
    200,
  );
  assert.equal(passwordChanges, 2);
  current = { ...staff, onboardingComplete: true };
  assert.equal(
    (
      await POST(
        request("/api/staff/onboarding/complete", { password: "ignored" }),
      )
    ).status,
    200,
  );
  assert.equal(passwordChanges, 2);
});
test("profile photos are decoded and re-encoded without metadata; fake images and oversized uploads fail", async () => {
  const sharp = require("sharp");
  const { preparePhoto, ownPhotoPath, MAX_PHOTO_BYTES } = load(
    "../src/lib/profile-photo.ts",
  );
  const input = await sharp({
    create: { width: 1000, height: 800, channels: 3, background: "#dde4d4" },
  })
    .withMetadata({ exif: { IFD0: { Artist: "Private camera detail" } } })
    .jpeg()
    .toBuffer();
  const output = await preparePhoto(input),
    info = await sharp(output).metadata();
  assert.equal(info.format, "webp");
  assert.ok(info.width <= 640 && info.height <= 640);
  assert.equal(info.exif, undefined);
  await assert.rejects(
    preparePhoto(
      Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"></svg>',
      ),
    ),
  );
  await assert.rejects(preparePhoto(Buffer.alloc(MAX_PHOTO_BYTES + 1)));
  assert.equal(ownPhotoPath(id, profile.photo_path), true);
  assert.equal(ownPhotoPath(id, `${other}/${id}.webp`), false);
  assert.equal(ownPhotoPath(id, `${id}/../secret.webp`), false);
});
test("calendar credentials use authenticated encryption and fail closed on tampering or missing keys", () => {
  const previous = process.env.CALENDAR_TOKEN_ENCRYPTION_KEY;
  process.env.CALENDAR_TOKEN_ENCRYPTION_KEY = crypto
    .randomBytes(32)
    .toString("base64");
  try {
    const {
      encryptCalendarSecret,
      decryptCalendarSecret,
      calendarEncryptionReady,
    } = load("../src/lib/calendar-secrets.ts");
    const a = encryptCalendarSecret("test-refresh-token"),
      b = encryptCalendarSecret("test-refresh-token");
    assert.notEqual(a, b);
    assert.ok(!a.includes("test-refresh-token"));
    assert.equal(decryptCalendarSecret(a), "test-refresh-token");
    assert.throws(() => decryptCalendarSecret(a.slice(0, -8) + "tampered"));
    process.env.CALENDAR_TOKEN_ENCRYPTION_KEY = "invalid";
    assert.equal(calendarEncryptionReady(), false);
    assert.throws(() => decryptCalendarSecret(a));
  } finally {
    if (previous === undefined)
      delete process.env.CALENDAR_TOKEN_ENCRYPTION_KEY;
    else process.env.CALENDAR_TOKEN_ENCRYPTION_KEY = previous;
  }
});
test("calendar range and meeting links validate month boundaries, IST and safe Google URLs", () => {
  const { monthRange, safeMeetLink } = load(
    "../src/lib/psychologist-calendar.ts",
  );
  assert.deepEqual(monthRange("2026-12"), {
    start: "2026-12-01T00:00:00+05:30",
    end: "2027-01-01T00:00:00+05:30",
  });
  for (const value of ["2026-13", "2026-00", "invalid", "2026-2"])
    assert.throws(() => monthRange(value));
  assert.equal(safeMeetLink("javascript:alert(1)"), "");
  assert.equal(
    safeMeetLink("https://meet.google.com.attacker.example/room"),
    "",
  );
  assert.equal(safeMeetLink("https://user:pass@meet.google.com/room"), "");
  assert.ok(safeMeetLink("https://meet.google.com/abc-defg-hij"));
});
test("calendar sync follows pagination, preserves all-day dates and excludes cancelled or unsafe meetings", async () => {
  const previous = global.fetch;
  let calls = 0;
  global.fetch = async (url, init) => {
    calls++;
    assert.equal(init.cache, "no-store");
    assert.equal(init.headers.Authorization, "Bearer test-token");
    return new Response(
      JSON.stringify(
        calls === 1
          ? {
              items: [
                {
                  id: "a",
                  summary: "Day away",
                  start: { date: "2026-12-07" },
                  end: { date: "2026-12-08" },
                },
                {
                  id: "b",
                  status: "cancelled",
                  start: { dateTime: "2026-12-01T10:00:00Z" },
                  end: { dateTime: "2026-12-01T11:00:00Z" },
                },
              ],
              nextPageToken: "next",
            }
          : {
              items: [
                {
                  id: "c",
                  start: { dateTime: "2026-12-07T10:00:00Z" },
                  end: { dateTime: "2026-12-07T11:00:00Z" },
                  hangoutLink: "https://attacker.example",
                },
              ],
            },
      ),
    );
  };
  try {
    const { googleCalendarEvents, monthRange } = load(
      "../src/lib/psychologist-calendar.ts",
    );
    const result = await googleCalendarEvents(
      "test-token",
      monthRange("2026-12"),
    );
    assert.equal(calls, 2);
    assert.equal(result.events.length, 2);
    assert.equal(result.events[0].allDay, true);
    assert.equal(result.events[1].meetLink, "");
    assert.equal(result.partial, false);
  } finally {
    global.fetch = previous;
  }
});
test("OAuth connection binds state and PKCE to the signed-in psychologist and encrypts refresh tokens", async () => {
  const keys = [
    "CALENDAR_TOKEN_ENCRYPTION_KEY",
    "GOOGLE_CLIENT_ID",
    "GOOGLE_CLIENT_SECRET",
    "NEXT_PUBLIC_SITE_URL",
  ];
  const previous = Object.fromEntries(
    keys.map((key) => [key, process.env[key]]),
  );
  const oldFetch = global.fetch;
  Object.assign(process.env, {
    CALENDAR_TOKEN_ENCRYPTION_KEY: crypto.randomBytes(32).toString("base64"),
    GOOGLE_CLIENT_ID: "test-client",
    GOOGLE_CLIENT_SECRET: "test-secret",
    NEXT_PUBLIC_SITE_URL: "https://manoyuti.example",
  });
  let actor = { ...staff, onboardingComplete: true },
    stored,
    exchanges = 0;
  const replacements = {
    "@/lib/staff-access": {
      psychologistAccess: async () => ({ error: null, staff: actor }),
    },
    "@/lib/supabase/service": {
      createServiceClient: () => ({
        from: () => ({
          upsert: async (value) => {
            stored = value;
            return { error: null };
          },
        }),
      }),
    },
  };
  try {
    const { POST } = load(
      "../src/app/api/staff/google/connect/route.ts",
      replacements,
    );
    const { GET } = load(
      "../src/app/api/staff/google/callback/route.ts",
      replacements,
    );
    const start = await POST(request("/api/staff/google/connect"));
    const location = new URL(start.headers.get("location"));
    assert.equal(location.hostname, "accounts.google.com");
    assert.equal(location.searchParams.get("code_challenge_method"), "S256");
    const cookie = start.cookies.get("manoyuti_calendar_oauth").value;
    const state = location.searchParams.get("state");
    const headers = {
      cookie: `manoyuti_calendar_oauth=${encodeURIComponent(cookie)}`,
    };
    global.fetch = async (url, init) => {
      if (url.includes("/token")) {
        exchanges++;
        assert.ok(new URLSearchParams(init.body).get("code_verifier"));
        return new Response(
          JSON.stringify({
            access_token: "test-access",
            refresh_token: "test-refresh",
            scope:
              "openid email https://www.googleapis.com/auth/calendar.events.owned",
          }),
        );
      }
      return new Response(
        JSON.stringify({ email: "google@example.com", email_verified: true }),
      );
    };
    const invalid = await GET(
      new NextRequest(
        `https://manoyuti.example/api/staff/google/callback?state=wrong&code=code`,
        { headers },
      ),
    );
    assert.ok(invalid.headers.get("location").includes("expired"));
    assert.equal(exchanges, 0);
    actor = { ...actor, user: { id: other } };
    const wrongUser = await GET(
      new NextRequest(
        `https://manoyuti.example/api/staff/google/callback?state=${state}&code=code`,
        { headers },
      ),
    );
    assert.ok(wrongUser.headers.get("location").includes("expired"));
    assert.equal(exchanges, 0);
    actor = { ...staff, onboardingComplete: true };
    const done = await GET(
      new NextRequest(
        `https://manoyuti.example/api/staff/google/callback?state=${state}&code=code`,
        { headers },
      ),
    );
    assert.ok(done.headers.get("location").includes("google=connected"));
    assert.equal(stored.psychologist_id, id);
    assert.equal(stored.refresh_token, undefined);
    assert.ok(!stored.refresh_token_encrypted.includes("test-refresh"));
    const secrets = load("../src/lib/calendar-secrets.ts");
    assert.equal(
      secrets.decryptCalendarSecret(stored.refresh_token_encrypted),
      "test-refresh",
    );
  } finally {
    global.fetch = oldFetch;
    for (const key of keys)
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
  }
});
test("calendar endpoint scopes bookings to the psychologist and never gives admin personal Google events", async () => {
  let actor = { ...staff, onboardingComplete: true },
    filters = [],
    googleReads = 0;
  const db = {
    from: (table) => {
      const q = {
        select: () => q,
        eq: (...args) => {
          filters.push(args);
          return q;
        },
        gte: () => q,
        lt: () => q,
        order: () => q,
        limit: () => q,
        update: () => q,
        then: (resolve) =>
          Promise.resolve({
            data: [
              {
                id: "booking",
                name: "Test Client",
                service_type: "individual",
                scheduled_at: "2026-12-07T10:00:00Z",
                session_location: "https://meet.google.com/abc",
                psychologist_id: id,
              },
            ],
            error: null,
          }).then(resolve),
      };
      return q;
    },
  };
  const calendar = load("../src/lib/psychologist-calendar.ts");
  const { GET } = load("../src/app/api/staff/calendar/route.ts", {
    "@/lib/staff": { getStaffUser: async () => actor },
    "@/lib/supabase/service": { createServiceClient: () => db },
    "@/lib/psychologist-calendar": {
      ...calendar,
      getPersonalCalendar: async () => ({
        calendar_email: "google@example.com",
      }),
      personalAccessToken: async () => "test-token",
      personalCalendarConfigured: () => true,
      googleCalendarEvents: async () => {
        googleReads++;
        return {
          events: [
            {
              id: "private-google",
              title: "Private appointment",
              start: "2026-12-07T12:00:00Z",
              end: "2026-12-07T13:00:00Z",
              allDay: false,
              meetLink: "",
              source: "google",
            },
          ],
          partial: false,
        };
      },
    },
  });
  let response = await GET(
    request(
      "/api/staff/calendar?month=2026-12&psychologist_id=" + other,
      {},
      "GET",
    ),
  );
  let data = await response.json();
  assert.ok(
    filters.some(([key, value]) => key === "psychologist_id" && value === id),
  );
  assert.ok(data.events.some((event) => event.id === "private-google"));
  assert.equal(data.connection.refresh_token_encrypted, undefined);
  actor = { ...actor, role: "admin" };
  filters = [];
  data = await (
    await GET(request("/api/staff/calendar?month=2026-12", {}, "GET"))
  ).json();
  assert.equal(googleReads, 1);
  assert.ok(!data.events.some((event) => event.id === "private-google"));
  actor = { ...staff, onboardingComplete: false };
  assert.equal(
    (await GET(request("/api/staff/calendar?month=2026-12", {}, "GET"))).status,
    403,
  );
});
test("personal Meet creation uses the psychologist token and recovers the same event on retry", async () => {
  const previous = global.fetch;
  const ids = [];
  let posts = 0;
  global.fetch = async (url, init) => {
    assert.equal(init.headers.Authorization, "Bearer personal-token");
    assert.ok(url.includes("/calendars/primary/events"));
    if (init.method === "POST") {
      posts++;
      ids.push(JSON.parse(init.body).id);
      if (posts === 2) return new Response("{}", { status: 409 });
    }
    return new Response(
      JSON.stringify({
        id: ids[0],
        hangoutLink: "https://meet.google.com/abc-defg-hij",
      }),
    );
  };
  try {
    const { createGoogleMeet } = load("../src/lib/google-meet.ts");
    const event = {
      summary: "Test",
      description: "Test",
      start: new Date("2026-12-07T10:00:00Z"),
      end: new Date("2026-12-07T11:00:00Z"),
      attendeeEmails: ["test@example.com"],
      requestId: "stable-test-request",
    };
    await createGoogleMeet(event, "personal-token");
    await createGoogleMeet(event, "personal-token");
    assert.equal(ids[0], ids[1]);
    assert.match(ids[0], /^[a-f0-9]{64}$/);
  } finally {
    global.fetch = previous;
  }
});
