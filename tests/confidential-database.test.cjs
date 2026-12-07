const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { PGlite } = require("@electric-sql/pglite");
const { btree_gist } = require("@electric-sql/pglite/contrib/btree_gist");
const { randomUUID } = require("node:crypto");

async function database({ beforeConfidential } = {}) {
  const pg = new PGlite({ extensions: { btree_gist } });
  await pg.exec(`create schema auth;create schema storage;create schema extensions;create role anon;create role authenticated;create role service_role bypassrls;
 create table auth.users(id uuid primary key);create table auth.sessions(id uuid primary key,user_id uuid,not_after timestamptz);create function auth.uid() returns uuid language sql as 'select null::uuid';
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(id uuid primary key,bucket_id text);alter table storage.objects enable row level security;`);
  const base = fs
    .readFileSync(path.resolve(__dirname, "../supabase/schema.sql"), "utf8")
    .replace('CREATE EXTENSION IF NOT EXISTS "uuid-ossp";', "")
    .replaceAll("uuid_generate_v4()", "gen_random_uuid()");
  await pg.exec(base);
  try {
    for (const migration of [
      "20261204070238_psychologist_accounts.sql",
      "20261206050038_psychologist_onboarding_calendar.sql",
      "20261207075543_confidential_scheduling.sql",
      "20261207102645_blog_publishing.sql",
    ]) {
      if (migration === "20261207075543_confidential_scheduling.sql")
        await beforeConfidential?.(pg);
      await pg.exec(
        fs.readFileSync(
          path.resolve(__dirname, "../supabase/migrations", migration),
          "utf8",
        ),
      );
    }
  } catch (error) {
    await pg.close();
    throw error;
  }
  const psy = randomUUID(),
    other = randomUUID();
  for (const id of [psy, other]) {
    await pg.query("insert into auth.users values($1)", [id]);
    await pg.query(
      `insert into public.psychologists(id,full_name,email,bio,onboarding_completed_at) values($1,'Synthetic psychologist',$2,'Synthetic private database test profile',now())`,
      [id, `${id}@example.com`],
    );
    await pg.query(
      `insert into public.psychologist_availability(psychologist_id,published,windows,notice_hours) values($1,true,$2,1)`,
      [
        id,
        JSON.stringify(
          Array.from({ length: 7 }, (_, day) => ({
            day,
            start: "09:00",
            end: "18:00",
          })),
        ),
      ],
    );
  }
  return { pg, psy, other };
}

test("legacy scheduled bookings and existing notes survive the full confidentiality migration", async () => {
  const ids = [randomUUID(), randomUUID(), randomUUID()];
  const { pg } = await database({
    beforeConfidential: async (db) => {
      for (let i = 0; i < ids.length; i++)
        await db.query(
          `insert into booking_requests(id,service_type,format,name,email,consent,status,scheduled_at,note) values($1,$2,'Online (video)','Synthetic legacy client','synthetic@example.com',true,$3,$4,$5)`,
          [
            ids[i],
            i === 0 ? "couples" : "individual",
            i === 0 ? "confirmed" : "pending",
            i === 0
              ? "2026-11-01T09:00:00Z"
              : i === 1
                ? "2026-11-02T09:00:00Z"
                : null,
            i === 1 ? "Synthetic legacy note awaiting encryption" : null,
          ],
        );
    },
  });
  try {
    const rows = (
      await pg.query(
        "select id,scheduled_at,scheduled_end,note,status from booking_requests where id=any($1::uuid[])",
        [ids],
      )
    ).rows;
    assert.equal(rows.length, 3);
    for (let i = 0; i < 2; i++) {
      const row = rows.find((r) => r.id === ids[i]);
      assert.equal(
        new Date(row.scheduled_end) - new Date(row.scheduled_at),
        (i === 0 ? 85 : 60) * 60000,
      );
      assert.equal(
        new Date(row.scheduled_at).toISOString(),
        `2026-11-0${i + 1}T09:00:00.000Z`,
      );
    }
    assert.equal(rows.find((r) => r.id === ids[0]).status, "confirmed");
    assert.equal(
      rows.find((r) => r.id === ids[1]).note,
      "Synthetic legacy note awaiting encryption",
    );
    assert.equal(rows.find((r) => r.id === ids[2]).scheduled_end, null);
    await assert.rejects(
      pg.query(
        "update booking_requests set scheduled_end=scheduled_at where id=$1",
        [ids[0]],
      ),
      (e) => e.code === "23514",
    );
    await assert.rejects(
      pg.query("update booking_requests set note='new plaintext' where id=$1", [
        ids[0],
      ]),
      (e) => e.code === "23514",
    );
  } finally {
    await pg.close();
  }
});
test("revoked Auth sessions stop staff access and plaintext notes cannot be reintroduced", async () => {
  const { pg, psy } = await database();
  try {
    const session = randomUUID();
    await pg.query("insert into auth.sessions(id,user_id) values($1,$2)", [
      session,
      psy,
    ]);
    await pg.exec("set role service_role");
    assert.equal(
      (
        await pg.query("select public.check_staff_session($1,$2) allowed", [
          psy,
          session,
        ])
      ).rows[0].allowed,
      true,
    );
    await pg.exec("reset role");
    await pg.query("delete from auth.sessions where id=$1", [session]);
    await pg.exec("set role service_role");
    assert.equal(
      (
        await pg.query("select public.check_staff_session($1,$2) allowed", [
          psy,
          session,
        ])
      ).rows[0].allowed,
      false,
    );
    await pg.exec("reset role");
    const b = payload(psy);
    await pg.query(
      "select public.reserve_available_booking($1::jsonb,$2::timestamptz)",
      [JSON.stringify(b), start()],
    );
    await assert.rejects(
      pg.query(
        "update public.booking_requests set note='plaintext forbidden' where id=$1",
        [b.id],
      ),
      (e) => e.code === "23514",
    );
  } finally {
    await pg.close();
  }
});

function start(days = 3, hour = 10) {
  const date = new Date(Date.now() + days * 86400000)
    .toISOString()
    .slice(0, 10);
  return `${date}T${hour}:00:00+05:30`;
}
function payload(psy) {
  return {
    id: randomUUID(),
    client_request_id: randomUUID(),
    psychologist_id: psy,
    name: "Synthetic client",
    email: "synthetic@example.com",
    service_type: "individual",
    format: "Online (video)",
    preferred_days: ["Mon"],
    preferred_times: ["Morning"],
    consent: true,
  };
}

test("full migration runs on PostgreSQL; 25 competing reservations yield one winner, buffers and ownership scopes hold", async () => {
  const { pg, psy, other } = await database();
  try {
    const results = await Promise.allSettled(
      Array.from({ length: 25 }, () =>
        pg.query(
          "select public.reserve_available_booking($1::jsonb,$2::timestamptz) as id",
          [JSON.stringify(payload(psy)), start()],
        ),
      ),
    );
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
    assert.equal(
      results.filter(
        (r) => r.status === "rejected" && r.reason.code === "23P01",
      ).length,
      24,
    );
    await assert.rejects(
      pg.query(
        "select public.reserve_available_booking($1::jsonb,$2::timestamptz)",
        [
          JSON.stringify(payload(psy)),
          start(3, "10:45".slice(0, 2)).replace("10:00", "10:45"),
        ],
      ),
      (e) => e.code === "23P01",
    );
    await pg.query(
      "select public.reserve_available_booking($1::jsonb,$2::timestamptz)",
      [JSON.stringify(payload(psy)), start(3, 11)],
    );
    await pg.query(
      "select public.reserve_available_booking($1::jsonb,$2::timestamptz)",
      [JSON.stringify(payload(other)), start()],
    );
    await assert.rejects(
      pg.query(
        "select public.reserve_available_booking($1::jsonb,$2::timestamptz)",
        [JSON.stringify(payload(psy)), start().replace("10:00", "08:00")],
      ),
      /Outside working hours/,
    );
    const row = (
      await pg.query(
        "select id from public.booking_requests where psychologist_id=$1 order by scheduled_at limit 1",
        [psy],
      )
    ).rows[0];
    await pg.query(
      "update public.booking_requests set status='cancelled' where id=$1",
      [row.id],
    );
    await pg.query(
      "select public.reserve_available_booking($1::jsonb,$2::timestamptz)",
      [JSON.stringify(payload(psy)), start()],
    );
  } finally {
    await pg.close();
  }
});

test("database denies every direct client/staff table read and public RPC; only service role can reserve", async () => {
  const { pg, psy } = await database();
  try {
    for (const role of ["anon", "authenticated"]) {
      await pg.exec(`set role ${role}`);
      for (const table of [
        "booking_requests",
        "clinical_records",
        "clinical_files",
        "privacy_audit",
        "privacy_requests",
        "booking_changes",
        "booking_access_codes",
        "appointment_outbox",
        "psychologist_availability",
      ])
        await assert.rejects(
          pg.exec(`select * from public.${table}`),
          (e) => e.code === "42501",
        );
      await assert.rejects(
        pg.query(
          "select public.reserve_available_booking($1::jsonb,$2::timestamptz)",
          [JSON.stringify(payload(psy)), start()],
        ),
        (e) => e.code === "42501",
      );
      await pg.exec("reset role");
    }
    await pg.exec("set role service_role");
    await pg.query(
      "select public.reserve_available_booking($1::jsonb,$2::timestamptz)",
      [JSON.stringify(payload(psy)), start()],
    );
    await pg.exec(
      "insert into public.privacy_audit(action) values('synthetic.test')",
    );
    await assert.rejects(
      pg.exec("update public.privacy_audit set action='tampered'"),
      (e) => e.code === "42501",
    );
    await assert.rejects(
      pg.exec("delete from public.privacy_audit"),
      (e) => e.code === "42501",
    );
  } finally {
    await pg.close();
  }
});

test("email codes expire, lock after five failures, cannot be replayed; rate counters are shared and atomic", async () => {
  const { pg, psy } = await database();
  try {
    const b = payload(psy);
    await pg.query(
      "select public.reserve_available_booking($1::jsonb,$2::timestamptz)",
      [JSON.stringify(b), start()],
    );
    const id = randomUUID();
    await pg.query(
      "insert into public.booking_access_codes(id,booking_id,code_hash) values($1,$2,$3)",
      [id, b.id, "test-hash"],
    );
    for (let i = 0; i < 5; i++)
      assert.equal(
        (
          await pg.query(
            "select public.verify_booking_access_code($1,$2) as id",
            [id, "wrong"],
          )
        ).rows[0].id,
        null,
      );
    assert.equal(
      (
        await pg.query(
          "select public.verify_booking_access_code($1,$2) as id",
          [id, "test-hash"],
        )
      ).rows[0].id,
      null,
    );
    const next = randomUUID();
    await pg.query(
      "insert into public.booking_access_codes(id,booking_id,code_hash) values($1,$2,$3)",
      [next, b.id, "test-hash"],
    );
    assert.equal(
      (
        await pg.query(
          "select public.verify_booking_access_code($1,$2) as id",
          [next, "test-hash"],
        )
      ).rows[0].id,
      b.id,
    );
    assert.equal(
      (
        await pg.query(
          "select public.verify_booking_access_code($1,$2) as id",
          [next, "test-hash"],
        )
      ).rows[0].id,
      null,
    );
    const expired = randomUUID();
    await pg.query(
      "insert into public.booking_access_codes(id,booking_id,code_hash,expires_at) values($1,$2,'hash',now()-interval '1 second')",
      [expired, b.id],
    );
    assert.equal(
      (
        await pg.query(
          "select public.verify_booking_access_code($1,$2) as id",
          [expired, "hash"],
        )
      ).rows[0].id,
      null,
    );
    const limits = await Promise.all(
      Array.from({ length: 20 }, () =>
        pg.query(
          "select public.consume_private_rate_limit('test-shared',5,600) as allowed",
        ),
      ),
    );
    assert.equal(limits.filter((r) => r.rows[0].allowed).length, 5);
  } finally {
    await pg.close();
  }
});

test("approval queues once, competing workers claim each job once, rescheduling is atomic and cancellation obsoletes reservations", async () => {
  const { pg, psy, other } = await database();
  try {
    const b = payload(psy);
    await pg.query(
      "select public.reserve_available_booking($1::jsonb,$2::timestamptz)",
      [JSON.stringify(b), start()],
    );
    await pg.query(
      "update public.booking_requests set status='confirmed',google_event_id='synthetic-google-event' where id=$1",
      [b.id],
    );
    await pg.query(
      "update public.booking_requests set status='confirmed' where id=$1",
      [b.id],
    );
    assert.equal(
      (
        await pg.query(
          "select count(*)::integer n from public.appointment_outbox",
        )
      ).rows[0].n,
      2,
    );
    await pg.exec("update public.appointment_outbox set due_at=now()");
    const claims = await Promise.all(
      Array.from({ length: 10 }, () =>
        pg.query("select * from public.claim_appointment_jobs(3)"),
      ),
    );
    const ids = claims.flatMap((c) => c.rows.map((r) => r.id));
    assert.equal(ids.length, 2);
    assert.equal(new Set(ids).size, 2);
    const change = randomUUID();
    await pg.query(
      "insert into public.booking_changes(id,booking_id,requested_start,booking_revision) values($1,$2,$3,1)",
      [change, b.id, start(4)],
    );
    await assert.rejects(
      pg.query("select public.resolve_booking_change($1,$2,true)", [
        change,
        other,
      ]),
      /unavailable/,
    );
    await pg.query("select public.resolve_booking_change($1,$2,true)", [
      change,
      psy,
    ]);
    const updated = (
      await pg.query(
        "select scheduled_at,revision from public.booking_requests where id=$1",
        [b.id],
      )
    ).rows[0];
    assert.equal(updated.revision, 2);
    assert.equal(Date.parse(updated.scheduled_at), Date.parse(start(4)));
    assert.equal(
      (
        await pg.query(
          "select count(*)::integer n from public.appointment_outbox where revision=2",
        )
      ).rows[0].n,
      3,
    );
    await assert.rejects(
      pg.query("select public.resolve_booking_change($1,$2,true)", [
        change,
        psy,
      ]),
      /unavailable/,
    );
    await pg.query(
      "update public.booking_requests set status='cancelled',revision=3 where id=$1",
      [b.id],
    );
    assert.equal(
      (
        await pg.query(
          "select count(*)::integer n from public.appointment_outbox where revision=3",
        )
      ).rows[0].n,
      2,
    );
    await pg.query(
      "select public.reserve_available_booking($1::jsonb,$2::timestamptz)",
      [JSON.stringify(payload(psy)), start(4)],
    );
  } finally {
    await pg.close();
  }
});
