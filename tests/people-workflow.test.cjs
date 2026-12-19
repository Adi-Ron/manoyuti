const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");
function load(relative, replacements = {}) {
  const file = path.resolve(__dirname, relative);
  const mod = new Module(file, module);
  mod.paths = module.paths;
  const original = mod.require.bind(mod);
  replacements = {
    "@/lib/care-plan-setup": { carePlansReady: async () => false },
    "@/lib/privacy-audit": {
      rateLimit: async () => {},
      PrivacyAccessError: class extends Error {},
    },
    "@/lib/availability": { availableSlots: async () => [] },
    "@/lib/client-privacy": {
      encryptClientData: () => "encrypted-test",
      PRIVATE_HEADERS: {},
    },
    "./staff-security": { staffSessionValid: async () => true },
    ...replacements,
  };
  mod.require = (name) =>
    replacements[name] ??
    (name === "@/lib/request-origin"
      ? load("../src/lib/request-origin.ts")
      : null) ??
    (["./psychologists", "@/lib/psychologists"].includes(name)
      ? people
      : name.startsWith("./") &&
          fs.existsSync(path.resolve(path.dirname(file), name + ".ts"))
        ? load(path.resolve(path.dirname(file), name + ".ts"))
        : original(name));
  mod._compile(
    ts.transpileModule(fs.readFileSync(file, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2020,
      },
    }).outputText,
    file,
  );
  return mod.exports;
}
const people = load("../src/lib/psychologists.ts");
test("trusted database reads explicitly bypass the Next.js data cache", async () => {
  let options;
  let fetchOptions;
  const previous = global.fetch;
  global.fetch = async (_input, init) => {
    fetchOptions = init;
    return new Response("{}");
  };
  try {
    const { createServiceClient } = load("../src/lib/supabase/service.ts", {
      "@supabase/supabase-js": {
        createClient: (_url, _key, config) => {
          options = config;
          return {};
        },
      },
    });
    createServiceClient();
    await options.global.fetch(
      "https://example.supabase.co/rest/v1/psychologists",
      { cache: "force-cache" },
    );
    assert.equal(fetchOptions.cache, "no-store");
  } finally {
    global.fetch = previous;
  }
});
test("request-origin validation supports public host headers and rejects cross-origin requests", () => {
  const { isSameOrigin } = load("../src/lib/request-origin.ts");
  const req = (origin, host = "127.0.0.1:3001", protocol = "http") =>
    new Request("http://localhost:3001/api/admin/people", {
      headers: { origin, host, "x-forwarded-proto": protocol },
    });
  assert.equal(isSameOrigin(req("http://127.0.0.1:3001")), true);
  assert.equal(
    isSameOrigin(
      req("https://manoyuti.vercel.app", "manoyuti.vercel.app", "https"),
    ),
    true,
  );
  assert.equal(
    isSameOrigin(
      req("http://manoyuti.vercel.app", "manoyuti.vercel.app", "https"),
    ),
    false,
  );
  for (const origin of [
    "https://attacker.example",
    "null",
    "http://127.0.0.1:3002",
    "http://127.0.0.1:3001/path",
    "http://127.0.0.1:3001@attacker.example",
  ])
    assert.equal(isSameOrigin(req(origin)), false);
});
const id = "11111111-2222-4333-8444-555555555555";
const other = "99999999-2222-4333-8444-555555555555";
const person = {
  id,
  full_name: "Test Psychologist",
  email: "psychologist@example.com",
  bio: "A short introduction",
  is_active: true,
  onboarding_completed_at: "2026-12-04T00:00:00Z",
  created_at: "2026-12-04T00:00:00Z",
};
const details = {
  full_name: " Test Psychologist ",
  email: "PSYCHOLOGIST@example.com",
  password: "test-initial-password",
  bio: "A short introduction",
};
function peopleDb({
  setupError = false,
  insertError = false,
  authError = null,
  current = person,
} = {}) {
  const calls = { created: [], inserted: [], deleted: [], updates: [] };
  const db = {
    auth: {
      admin: {
        createUser: async (input) => {
          calls.created.push(input);
          return {
            data: { user: authError ? null : { id } },
            error: authError,
          };
        },
        deleteUser: async (value) => {
          calls.deleted.push(value);
          return { error: null };
        },
      },
    },
    from: (table) => {
      assert.equal(table, "psychologists");
      let inserted = false;
      let updated = false;
      const q = {
        select: () => q,
        limit: async () => ({ error: setupError ? {} : null }),
        eq: () => q,
        insert: (value) => {
          calls.inserted.push(value);
          inserted = true;
          return q;
        },
        update: (value) => {
          calls.updates.push(value);
          updated = true;
          return q;
        },
        single: async () => ({
          data: insertError ? null : person,
          error: insertError ? {} : null,
        }),
        maybeSingle: async () => ({
          data: updated ? { ...person, ...calls.updates.at(-1) } : current,
          error: null,
        }),
      };
      return q;
    },
  };
  return { db, calls };
}
test("account provisioning sends passwords only to Auth and rolls back partial accounts", async () => {
  const { db, calls } = peopleDb();
  const created = await people.createPsychologist(db, details);
  assert.equal(created.id, id);
  assert.equal(created.password, undefined);
  assert.deepEqual(calls.created, [
    { email: person.email, password: details.password, email_confirm: true },
  ]);
  assert.equal(calls.inserted[0].password, undefined);
  assert.equal(calls.inserted[0].id, id);
  const missing = peopleDb({ setupError: true });
  await assert.rejects(
    people.createPsychologist(missing.db, details),
    (error) => error.status === 503,
  );
  assert.equal(missing.calls.created.length, 0);
  const partial = peopleDb({ insertError: true });
  await assert.rejects(
    people.createPsychologist(partial.db, details),
    (error) => error.status === 503,
  );
  assert.deepEqual(partial.calls.deleted, [id]);
  const duplicate = peopleDb({ authError: { status: 422 } });
  await assert.rejects(
    people.createPsychologist(duplicate.db, details),
    (error) => error.status === 409,
  );
  assert.equal(duplicate.calls.inserted.length, 0);
  assert.equal(duplicate.calls.deleted.length, 0);
});
test("people validation rejects invalid details without accepting access roles from the caller", () => {
  for (const input of [
    null,
    [],
    { ...details, password: "short" },
    { ...details, email: "invalid" },
    { ...details, full_name: "" },
    { ...details, bio: "x".repeat(501) },
    { ...details, is_active: "yes" },
  ])
    assert.throws(
      () => people.validatePsychologist(input, true),
      people.PeopleError,
    );
  const result = people.validatePsychologist(
    { ...details, role: "admin", id: other },
    true,
  );
  assert.equal(result.role, undefined);
  assert.equal(result.id, undefined);
  assert.equal(result.email, person.email);
});
const request = (body, origin = "https://manoyuti.example", method = "POST") =>
  new Request("https://manoyuti.example/api/admin/people", {
    method,
    headers: { origin },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
test("people account endpoints require admin and same origin; edits cannot change login or role", async () => {
  let admin = null;
  const { db, calls } = peopleDb();
  const replacements = {
    "@/lib/admin": { getAdminUser: async () => admin },
    "@/lib/supabase/service": { createServiceClient: () => db },
  };
  const { POST } = load("../src/app/api/admin/people/route.ts", replacements);
  assert.equal((await POST(request(details))).status, 403);
  admin = { user: { id: other } };
  assert.equal(
    (await POST(request(details, "https://attacker.example"))).status,
    403,
  );
  assert.equal((await POST(request("x".repeat(4001)))).status, 413);
  assert.equal((await POST(request("{"))).status, 400);
  const response = await POST(request(details));
  assert.equal(response.status, 201);
  assert.equal((await response.json()).person.password, undefined);
  const { PATCH } = load(
    "../src/app/api/admin/people/[id]/route.ts",
    replacements,
  );
  assert.equal(
    (
      await PATCH(
        request(
          {
            ...details,
            is_active: false,
            role: "admin",
            email: "changed@example.com",
          },
          undefined,
          "PATCH",
        ),
        { params: { id } },
      )
    ).status,
    200,
  );
  assert.deepEqual(calls.updates, [
    { full_name: person.full_name, bio: person.bio, is_active: false },
  ]);
  admin = null;
  assert.equal(
    (await PATCH(request(details, undefined, "PATCH"), { params: { id } }))
      .status,
    403,
  );
});
test("psychologist workspace access uses current trusted records and ignores editable metadata", async () => {
  let current = person;
  let user = { id, email: person.email, user_metadata: { role: "admin" } };
  const { getStaffUser } = load("../src/lib/staff.ts", {
    react: { cache: (fn) => fn },
    "./admin": { getAdminUser: async () => null },
    "./supabase/server": {
      createClient: () => ({
        auth: { getUser: async () => ({ data: { user } }) },
      }),
    },
    "./supabase/service": {
      createServiceClient: () => peopleDb({ current }).db,
    },
  });
  assert.equal((await getStaffUser()).role, "psychologist");
  current = { ...person, is_active: false };
  assert.equal(await getStaffUser(), null);
  current = person;
  user = { ...user, email: "someone@example.com" };
  assert.equal(await getStaffUser(), null);
  current = null;
  assert.equal(await getStaffUser(), null);
});
test("public directory exposes only bookable names and introductions", async () => {
  let columns;
  let filter;
  const db = {
    from: () => ({
      select: (value) => {
        columns = value;
        return {
          eq: (key, value) => {
            filter = [key, value];
            return {
              not: (column, operator, value) => {
                assert.deepEqual(
                  [column, operator, value],
                  ["onboarding_completed_at", "is", null],
                );
                return {
                  order: async () => ({
                    data: [
                      { id, full_name: person.full_name, bio: person.bio },
                    ],
                    error: null,
                  }),
                };
              },
            };
          },
        };
      },
    }),
  };
  const { GET } = load("../src/app/api/psychologists/route.ts", {
    "@/lib/supabase/service": { createServiceClient: () => db },
  });
  const response = await GET();
  const body = await response.json();
  assert.equal(
    columns,
    "id,full_name,bio,specialisation,experience_band,updated_at",
  );
  assert.deepEqual(filter, ["is_active", true]);
  assert.equal(body.psychologists[0].email, undefined);
  assert.equal(response.headers.get("cache-control"), "no-store");
});
test("booking assignment rejects unavailable psychologists and never trusts a supplied recipient email", async () => {
  const previous = {
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    key: process.env.SUPABASE_SERVICE_ROLE_KEY,
  };
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test";
  let active = true;
  let inserted;
  let recipient;
  const db = {
    from: (table) => {
      if (table === "psychologists")
        return peopleDb({ current: { ...person, is_active: active } }).db.from(
          table,
        );
      let patch;
      const q = {
        insert: (value) => {
          inserted = value;
          return q;
        },
        select: () => q,
        single: async () => ({ data: { id: other }, error: null }),
        update: (value) => {
          patch = value;
          return q;
        },
        eq: () => q,
        is: () => q,
        maybeSingle: async () => ({ data: { id: other }, error: null }),
        then: (resolve) => Promise.resolve({ error: null }).then(resolve),
      };
      return q;
    },
  };
  const { POST } = load("../src/app/api/booking/route.ts", {
    "@/lib/supabase/service": { createServiceClient: () => db },
    "@/lib/booking-validation": load("../src/lib/booking-validation.ts"),
    "@/lib/booking-status": { bookingStatusUrl: () => "/private-status" },
    "@/lib/booking-mail": {
      sendTherapistBookingNotification: async (_booking, email) => {
        recipient = email;
        return { status: "sent" };
      },
    },
  });
  const body = {
    service_type: "individual",
    format: "Online (video)",
    preferred_days: ["Mon"],
    preferred_times: ["Morning"],
    name: "Test Client",
    email: "client@example.com",
    consent: true,
    psychologist_id: id,
    psychologist_email: "attacker@example.com",
  };
  try {
    assert.equal((await POST(request(body))).status, 200);
    assert.equal(inserted.psychologist_id, id);
    assert.equal(inserted.psychologist_email, undefined);
    assert.equal(recipient, person.email);
    active = false;
    inserted = null;
    assert.equal((await POST(request(body))).status, 400);
    assert.equal(inserted, null);
    assert.equal(
      (await POST(request({ ...body, psychologist_id: "invalid" }))).status,
      400,
    );
  } finally {
    if (previous.url === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = previous.url;
    if (previous.key === undefined)
      delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = previous.key;
  }
});
