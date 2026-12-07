const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { PGlite } = require("@electric-sql/pglite");
async function fixture() {
  const pg = new PGlite();
  await pg.exec(`create schema auth;create schema storage;create role anon;create role authenticated;create role service_role bypassrls;
 create table auth.users(id uuid primary key);create table public.profiles(id uuid primary key,role text);
 grant usage on schema public to anon,authenticated,service_role;grant select on public.profiles to service_role;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(id uuid primary key,bucket_id text);alter table storage.objects enable row level security;`);
  await pg.exec(
    fs.readFileSync(
      path.resolve(
        __dirname,
        "../supabase/migrations/20261207102645_blog_publishing.sql",
      ),
      "utf8",
    ),
  );
  const admin = randomUUID(),
    editor = randomUUID(),
    other = randomUUID();
  for (const id of [admin, editor, other])
    await pg.query("insert into auth.users values($1)", [id]);
  await pg.query("insert into profiles values($1,'admin')", [admin]);
  for (const id of [editor, other])
    await pg.query(
      "insert into blog_editors(id,email,full_name,public_slug) values($1,$2,'Synthetic author',$3)",
      [id, `${id}@example.com`, `author-${id}`],
    );
  const post = randomUUID(),
    draft = {
      title: "Published A",
      slug: "synthetic-article",
      body: { type: "doc", content: [] },
    };
  await pg.query(
    "insert into journal_posts(id,owner_id,draft) values($1,$2,$3)",
    [post, editor, JSON.stringify(draft)],
  );
  await pg.exec("set role service_role");
  const mutate = async (
    action,
    revision,
    payload = null,
    actor = editor,
    assets = [],
  ) =>
    (
      await pg.query("select * from public.journal_mutate($1,$2,$3,$4,$5,$6)", [
        post,
        actor,
        revision,
        action,
        payload && JSON.stringify(payload),
        assets,
      ])
    ).rows[0];
  return { pg, admin, editor, other, post, draft, mutate };
}
test("journal SQL runs; only owner/admin can mutate, membership deactivation is immediate, browser roles have no access", async () => {
  const f = await fixture();
  try {
    await assert.rejects(
      f.mutate("save", 1, f.draft, f.other),
      (e) => e.code === "42501",
    );
    for (const role of ["anon", "authenticated"]) {
      await f.pg.exec(`reset role;set role ${role}`);
      for (const table of [
        "blog_editors",
        "journal_posts",
        "journal_versions",
        "journal_assets",
        "journal_version_assets",
        "journal_legacy_routes",
        "journal_slug_aliases",
      ])
        await assert.rejects(
          f.pg.query(`select * from public.${table}`),
          (e) => e.code === "42501",
        );
      await assert.rejects(
        f.mutate("publish", 1, f.draft),
        (e) => e.code === "42501",
      );
    }
    await f.pg.exec("reset role;set role service_role");
    await f.pg.query("update blog_editors set is_active=false where id=$1", [
      f.editor,
    ]);
    await assert.rejects(
      f.mutate("save", 1, f.draft),
      (e) => e.code === "42501",
    );
    const saved = await f.mutate("save", 1, f.draft, f.admin);
    assert.equal(saved.revision, 2);
  } finally {
    await f.pg.close();
  }
});
test("publication is an immutable snapshot; competing saves conflict; URL redirects, withdrawal and restore retain private history", async () => {
  const f = await fixture();
  try {
    let p = await f.mutate("publish", 1, f.draft);
    assert.equal(p.status, "published");
    const first = p.published_version_id;
    const newer = { ...f.draft, title: "Private B", slug: "new-article" };
    p = await f.mutate("save", p.revision, newer);
    assert.equal(p.published_version_id, first);
    assert.equal(
      (
        await f.pg.query("select payload from journal_versions where id=$1", [
          first,
        ])
      ).rows[0].payload.title,
      "Published A",
    );
    await assert.rejects(f.mutate("save", 2, newer), (e) => e.code === "40001");
    await assert.rejects(f.mutate("publish", p.revision, f.draft));
    p = await f.mutate("publish", p.revision, newer);
    assert.equal(p.published_slug, "new-article");
    assert.equal(
      (
        await f.pg.query(
          "select post_id from journal_slug_aliases where slug=$1",
          ["synthetic-article"],
        )
      ).rows[0].post_id,
      f.post,
    );
    await assert.rejects(
      f.pg.query("update journal_versions set payload='{}' where id=$1", [
        first,
      ]),
      (e) => e.code === "42501",
    );
    p = await f.mutate("unpublish", p.revision);
    assert.equal(p.status, "draft");
    assert.equal(
      (
        await f.pg.query(
          "select id from journal_posts where status='published'",
        )
      ).rows.length,
      0,
    );
    p = await f.mutate("restore", p.revision, f.draft);
    assert.equal(p.status, "draft");
    assert.equal(p.draft.title, "Published A");
  } finally {
    await f.pg.close();
  }
});
test("reserved original routes cannot be taken; original import is atomic and idempotent, and unpublished originals never fall back", async () => {
  const f = await fixture();
  try {
    const original = { ...f.draft, slug: "exam-stress-and-sleep" };
    let p = await f.mutate("save", 1, original);
    await assert.rejects(
      f.mutate("publish", p.revision, original),
      (e) => e.code === "23505",
    );
    await assert.rejects(
      f.pg.query("select journal_import_legacy($1,$2,$3)", [
        f.editor,
        original.slug,
        JSON.stringify(original),
      ]),
      (e) => e.code === "42501",
    );
    const imported = await f.pg.query(
      "select journal_import_legacy($1,$2,$3) id",
      [f.admin, original.slug, JSON.stringify(original)],
    );
    const id = imported.rows[0].id;
    assert.equal(
      (
        await f.pg.query("select journal_import_legacy($1,$2,$3) id", [
          f.admin,
          original.slug,
          JSON.stringify(original),
        ])
      ).rows[0].id,
      id,
    );
    assert.equal(
      (
        await f.pg.query(
          "select managed from journal_legacy_routes where post_id=$1",
          [id],
        )
      ).rows[0].managed,
      false,
    );
    await f.pg.query("select journal_mutate($1,$2,1,'publish',$3)", [
      id,
      f.admin,
      JSON.stringify(original),
    ]);
    await f.pg.query("select journal_mutate($1,$2,2,'unpublish')", [
      id,
      f.admin,
    ]);
    assert.equal(
      (
        await f.pg.query(
          "select managed from journal_legacy_routes where post_id=$1",
          [id],
        )
      ).rows[0].managed,
      true,
    );
  } finally {
    await f.pg.close();
  }
});
test("publish rejects another author’s private assets and conflicting slug claims", async () => {
  const f = await fixture();
  try {
    const asset = randomUUID();
    await f.pg.query(
      "insert into journal_assets(id,owner_id,storage_path,width,height) values($1,$2,'synthetic.webp',30,30)",
      [asset, f.other],
    );
    await assert.rejects(
      f.mutate("publish", 1, f.draft, f.editor, [asset]),
      (e) => e.code === "42501",
    );
    assert.equal(
      (await f.pg.query("select journal_asset_is_public($1) allowed", [asset]))
        .rows[0].allowed,
      false,
    );
    // An administrator may use an editorial asset; public access follows the current snapshot only.
    let approved = await f.mutate("publish", 1, f.draft, f.admin, [asset]);
    assert.equal(
      (await f.pg.query("select journal_asset_is_public($1) allowed", [asset]))
        .rows[0].allowed,
      true,
    );
    approved = await f.mutate("unpublish", approved.revision, null, f.admin);
    assert.equal(
      (await f.pg.query("select journal_asset_is_public($1) allowed", [asset]))
        .rows[0].allowed,
      false,
    );
    const second = randomUUID();
    await f.pg.query(
      "insert into journal_posts(id,owner_id,draft) values($1,$2,$3)",
      [second, f.other, JSON.stringify(f.draft)],
    );
    await f.mutate("publish", approved.revision, f.draft);
    await assert.rejects(
      f.pg.query("select journal_mutate($1,$2,1,'publish',$3)", [
        second,
        f.other,
        JSON.stringify(f.draft),
      ]),
      (e) => e.code === "23505",
    );
  } finally {
    await f.pg.close();
  }
});
