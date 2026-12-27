const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const fs = require("node:fs");
const { PGlite } = require("@electric-sql/pglite");
const { btree_gist } = require("@electric-sql/pglite/contrib/btree_gist");
const read = (file) =>
  fs.readFileSync(
    require("node:path").resolve(__dirname, "../supabase", file),
    "utf8",
  );

test("earlier-time offers require opt-in, retain an original booking on a conflict, and queue the calendar update on acceptance", async () => {
  const pg = new PGlite({ extensions: { btree_gist } });
  try {
    await pg.exec(`create schema auth; create schema storage; create schema extensions;
      create role anon; create role authenticated; create role service_role bypassrls;
      create table auth.users(id uuid primary key); create table auth.sessions(id uuid primary key,user_id uuid,not_after timestamptz);
      create function auth.uid() returns uuid language sql as 'select null::uuid';
      create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
      create table storage.objects(id uuid primary key,bucket_id text); alter table storage.objects enable row level security;`);
    await pg.exec(
      read("schema.sql")
        .replace('CREATE EXTENSION IF NOT EXISTS "uuid-ossp";', "")
        .replaceAll("uuid_generate_v4()", "gen_random_uuid()"),
    );
    for (const file of [
      "20261204070238_psychologist_accounts.sql",
      "20261206050038_psychologist_onboarding_calendar.sql",
      "20261207075543_confidential_scheduling.sql",
      "20261221020000_waitlist.sql",
      "20261221020000_waitlist.sql",
    ])
      await pg.exec(read("migrations/" + file));
    const psy = randomUUID();
    await pg.query("insert into auth.users values($1)", [psy]);
    await pg.query(
      "insert into psychologists(id,full_name,email,bio,onboarding_completed_at) values($1,'Synthetic','synthetic@example.com','Example',now())",
      [psy],
    );
    await pg.query(
      "insert into psychologist_availability(psychologist_id,published,windows) values($1,true,$2)",
      [
        psy,
        JSON.stringify(
          Array.from({ length: 7 }, (_, day) => ({
            day,
            start: "08:00",
            end: "19:00",
          })),
        ),
      ],
    );
    const at = (days) => {
      const date = new Date(Date.now() + days * 86400000);
      date.setUTCHours(5, 30, 0, 0);
      return date.toISOString();
    };
    const appointment = async (days) => {
      const id = randomUUID();
      await pg.query(
        `insert into booking_requests(id,psychologist_id,service_type,format,name,email,status,consent,scheduled_at,google_event_id)
        values($1,$2,'individual','Online (video)','Synthetic','synthetic@example.com','confirmed',true,$3,'synthetic-event')`,
        [id, psy, at(days)],
      );
      return id;
    };
    const released = await appointment(2),
      first = await appointment(4),
      second = await appointment(5),
      untouched = await appointment(6);
    for (const id of [first, second, untouched])
      await pg.query("select set_earlier_appointment_alerts($1,true)", [id]);
    await pg.query("select set_earlier_appointment_alerts($1,false)", [
      untouched,
    ]);
    await pg.query(
      "update booking_requests set status='cancelled',revision=revision+1 where id=$1",
      [released],
    );
    const offers = (
      await pg.query("select id, booking_id from appointment_waitlist_offers")
    ).rows;
    assert.deepEqual(
      offers.map((x) => x.booking_id).sort(),
      [first, second].sort(),
    );
    await pg.query("select * from claim_earlier_appointment_offer()");
    await pg.query("update appointment_waitlist_offers set state='sent'");
    const firstOffer = offers.find((x) => x.booking_id === first).id,
      secondOffer = offers.find((x) => x.booking_id === second).id;
    await assert.rejects(
      pg.query("select accept_earlier_appointment($1,$2)", [
        first,
        secondOffer,
      ]),
    );
    await pg.query("select accept_earlier_appointment($1,$2)", [
      first,
      firstOffer,
    ]);
    await assert.rejects(
      pg.query("select accept_earlier_appointment($1,$2)", [
        second,
        secondOffer,
      ]),
      (e) => e.code === "23P01",
    );
    const visit = async (id) =>
      (
        await pg.query(
          "select scheduled_at,revision from booking_requests where id=$1",
          [id],
        )
      ).rows[0];
    assert.equal((await visit(first)).scheduled_at.toISOString(), at(2));
    assert.equal((await visit(second)).scheduled_at.toISOString(), at(5));
    assert.equal((await visit(second)).revision, 1);
    const queued = (
      await pg.query(
        "select kind from appointment_outbox where booking_id=$1 and revision=2",
        [first],
      )
    ).rows;
    assert.deepEqual(queued.map((x) => x.kind).sort(), [
      "confirmation",
      "google_reschedule",
      "reminder",
    ]);
    assert.equal(
      (
        await pg.query(
          "select * from appointment_waitlist where booking_id=$1",
          [first],
        )
      ).rows.length,
      0,
    );
    for (const role of ["anon", "authenticated"]) {
      await pg.exec("set role " + role);
      await assert.rejects(
        pg.query("select set_earlier_appointment_alerts($1,true)", [untouched]),
      );
      await assert.rejects(
        pg.query("select * from appointment_waitlist_offers"),
      );
      await pg.exec("reset role");
    }
  } finally {
    await pg.close();
  }
});

test("a checked opening emails a private verified-page link once; changed availability defers delivery", async () => {
  const load = require("./helpers/load.cjs");
  const id = randomUUID(),
    offerId = randomUUID(),
    starts = new Date(Date.now() + 86400000).toISOString();
  const offer = {
    id: offerId,
    booking_id: id,
    starts_at: starts,
    revision: 1,
    state: "queued",
    next_check: starts,
  };
  const booking = {
    id,
    psychologist_id: randomUUID(),
    service_type: "individual",
    email: "synthetic@example.com",
    scheduled_at: new Date(Date.now() + 3 * 86400000).toISOString(),
    revision: 1,
    status: "confirmed",
  };
  let free = false;
  const sent = [];
  const db = {
    rpc: async () => {
      if (offer.state !== "queued") return { data: [] };
      offer.state = "checking";
      return { data: [{ ...offer }] };
    },
    from(table) {
      const row = table === "appointment_waitlist_offers" ? offer : booking;
      let patch;
      const filters = [];
      const apply = () => {
        if (filters.every((f) => f())) {
          if (patch) Object.assign(row, patch);
          return { data: { ...row }, error: null };
        }
        return { data: null, error: null };
      };
      const query = {
        select: () => query,
        eq: (key, value) => {
          filters.push(() => row[key] === value);
          return query;
        },
        update: (value) => {
          patch = value;
          return query;
        },
        maybeSingle: async () => apply(),
        then: (resolve, reject) =>
          Promise.resolve(apply()).then(resolve, reject),
      };
      return query;
    },
  };
  const { processWaitlistOffer } = load("src/lib/waitlist.ts", {
    "./availability": { availableSlots: async () => (free ? [starts] : []) },
    "./booking-status": {
      bookingStatusUrl: () => "https://example.com/private",
    },
    "./booking-mail": {
      isBookingMailConfigured: () => true,
      deliverPrivateEmail: async (...args) => {
        sent.push(args);
        return { status: "sent" };
      },
    },
  });
  assert.equal(await processWaitlistOffer(db), "deferred");
  assert.equal(sent.length, 0);
  free = true;
  assert.equal(await processWaitlistOffer(db), "sent");
  assert.equal(await processWaitlistOffer(db), "idle");
  assert.equal(sent.length, 1);
  assert.equal(sent[0][0], booking.email);
  assert.ok(sent[0][2].includes("https://example.com/private#earlier-times"));
  assert.ok(!sent[0][2].includes(booking.service_type));
  assert.ok(!sent[0][2].includes(starts));
});
