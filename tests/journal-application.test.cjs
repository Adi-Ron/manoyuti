const { test } = require("node:test");
const assert = require("node:assert/strict");
const load = require("./helpers/load.cjs");
const { NextRequest } = require("next/server");
const content = load("src/lib/journal-content.ts");
const authorId = "11111111-2222-4333-8444-555555555555",
  postId = "22222222-2222-4333-8444-555555555555",
  assetId = "33333333-2222-4333-8444-555555555555";
const valid = () => ({
  ...content.emptyJournalDraft({ name: "Synthetic author" }),
  title: "A useful article",
  slug: "useful-article",
  excerpt: "A clear introduction.",
  seoDescription: "A useful search description.",
  body: {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          {
            type: "text",
            text: "A calm, useful discussion of emotional wellbeing. ".repeat(
              8,
            ),
          },
        ],
      },
    ],
  },
});
function dbMock(resolve) {
  const calls = [];
  const db = {
    from(table) {
      const call = { table, filters: [] };
      calls.push(call);
      const q = {
        select(s) {
          call.select = s;
          return q;
        },
        eq(k, v) {
          call.filters.push([k, v]);
          return q;
        },
        in(k, v) {
          call.filters.push([k, v]);
          return q;
        },
        not() {
          return q;
        },
        order() {
          return q;
        },
        limit() {
          return q;
        },
        range() {
          return q;
        },
        maybeSingle() {
          return Promise.resolve(resolve(call));
        },
        then(ok, bad) {
          return Promise.resolve(resolve(call)).then(ok, bad);
        },
      };
      return q;
    },
  };
  return { db, calls };
}
test("article validation strips privileged fields and unsafe attributes, rejects executable URLs/formatting, and bounds nested content", () => {
  const d = valid();
  d.role = "admin";
  d.owner_id = "attacker";
  d.body.content[0].attrs = { onclick: "evil()" };
  const clean = content.validateJournalDraft(d);
  assert.equal(clean.role, undefined);
  assert.equal(clean.owner_id, undefined);
  assert.equal(clean.body.content[0].attrs, undefined);
  assert.deepEqual(content.publicationIssues(clean), []);
  for (const href of [
    "javascript:alert(1)",
    "data:text/html,evil",
    "//evil.example",
    "https://user:pass@example.com",
  ])
    assert.throws(() =>
      content.validateJournalDraft({
        ...valid(),
        body: {
          type: "doc",
          content: [
            {
              type: "paragraph",
              content: [
                {
                  type: "text",
                  text: "bad",
                  marks: [{ type: "link", attrs: { href } }],
                },
              ],
            },
          ],
        },
      }),
    );
  assert.throws(() =>
    content.validateJournalDraft({
      ...valid(),
      body: { type: "doc", content: [{ type: "script", text: "evil" }] },
    }),
  );
  assert.throws(() =>
    content.validateJournalDraft({
      ...valid(),
      coverId: assetId,
      body: {
        type: "doc",
        content: [
          {
            type: "image",
            attrs: { src: "https://evil.example/track", alt: "Tracker" },
          },
        ],
      },
    }),
  );
  let tree = { type: "paragraph" };
  for (let i = 0; i < 20; i++) tree = { type: "blockquote", content: [tree] };
  assert.throws(() =>
    content.validateJournalDraft({
      ...valid(),
      body: { type: "doc", content: [tree] },
    }),
  );
  assert.ok(
    content
      .publicationIssues({ ...valid(), coverId: assetId })
      .some((x) => /alt/.test(x)),
  );
  assert.throws(() =>
    content.validateJournalDraft({
      ...valid(),
      references: [
        { title: "Source", url: "https://example.com", date: "2026-02-30" },
      ],
    }),
  );
});
test("published metadata uses visible author/context, canonical and indexing preference; JSON-LD cannot break out of a script", () => {
  const { articleMetadata, articleStructuredData } = load(
    "src/lib/journal-seo.ts",
  );
  const draft = {
    ...valid(),
    noindex: true,
    canonical: "https://example.com/original",
    summary: "A useful summary",
    references: [
      {
        title: "Research",
        url: "https://example.com/research",
        publisher: "Example journal",
        date: "2025-01-01",
      },
    ],
  };
  const article = {
    id: postId,
    slug: draft.slug,
    draft,
    publishedAt: "2026-12-07T10:00:00Z",
    modifiedAt: "2026-12-07T12:00:00Z",
  };
  const meta = articleMetadata(article);
  assert.equal(meta.robots.index, false);
  assert.equal(meta.alternates.canonical, draft.canonical);
  assert.equal(meta.openGraph.publishedTime, article.publishedAt);
  const json = articleStructuredData(article);
  assert.equal(json["@graph"][0].author.name, draft.author.name);
  assert.equal(json["@graph"][0].citation[0].url, draft.references[0].url);
  assert.equal(JSON.stringify(json).includes("email"), false);
  const escaped = content.escapeJsonLd({
    title: "</script><script>evil</script>",
  });
  assert.equal(escaped.includes("<"), false);
  assert.equal(JSON.parse(escaped).title, "</script><script>evil</script>");
});
test("public queries use only current immutable publication pointers; private drafts and account identities are never selected", async () => {
  const old = process.env.BLOG_PUBLISHING_ENABLED;
  process.env.BLOG_PUBLISHING_ENABLED = "true";
  try {
    const f = dbMock((c) =>
      c.table === "journal_posts"
        ? {
            data: [
              {
                id: postId,
                published_slug: "useful-article",
                published_version_id: "version-a",
                first_published_at: "2026-12-07",
                published_modified_at: "2026-12-07",
              },
            ],
          }
        : c.table === "journal_versions"
          ? { data: [{ id: "version-a", payload: valid() }] }
          : { data: [] },
    );
    const lib = load("src/lib/journal-public.ts", {
      "./supabase/service": { createServiceClient: () => f.db },
    });
    const result = await lib.publicJournalArticles();
    assert.equal(result[0].draft.title, "A useful article");
    assert.equal(f.calls[0].select.includes("draft"), false);
    assert.equal(
      f.calls.some((c) => c.table === "blog_editors"),
      false,
    );
    assert.deepEqual(f.calls[1].filters, [["id", ["version-a"]]]);
    const unavailable = dbMock(() => ({
      error: { message: "private database detail" },
    }));
    const fail = load("src/lib/journal-public.ts", {
      "./supabase/service": { createServiceClient: () => unavailable.db },
    });
    await assert.rejects(
      fail.resolveJournalSlug("exam-stress-and-sleep"),
      /temporarily unavailable/,
    );
  } finally {
    if (old === undefined) delete process.env.BLOG_PUBLISHING_ENABLED;
    else process.env.BLOG_PUBLISHING_ENABLED = old;
  }
});
test("editor-only identity cannot enter clinical workspaces; current active membership and MFA are required for editorial access", async () => {
  const user = { id: authorId, email: "writer@example.com" };
  const membership = {
    id: authorId,
    email: user.email,
    full_name: "Writer",
    is_active: true,
  };
  const f = dbMock(() => ({ data: membership }));
  const staff = load("src/lib/staff.ts", {
    "./admin": { getAdminUser: async () => null },
    "./supabase/server": {
      createClient: async () => ({
        auth: { getUser: async () => ({ data: { user } }) },
      }),
    },
    "./supabase/service": { createServiceClient: () => f.db },
    "./psychologists": { assignedPsychologist: async () => null },
    "./staff-security": { staffSessionValid: async () => true },
  });
  assert.equal((await staff.getStaffIdentity()).role, "editor");
  assert.equal(await staff.getStaffUser(), null);
  for (const [mfa, active, email, expected] of [
    [true, true, user.email, true],
    [false, true, user.email, false],
    [true, false, user.email, false],
    [true, true, "changed@example.com", false],
  ]) {
    const fixture = dbMock(() => ({
      data: active ? { ...membership, email } : null,
    }));
    const lib = load("src/lib/journal-access.ts", {
      "./staff": { getStaffIdentity: async () => ({ user, role: "editor" }) },
      "./staff-security": { staffSessionValid: async () => mfa },
      "./supabase/service": { createServiceClient: () => fixture.db },
    });
    assert.equal(Boolean(await lib.getJournalActor()), expected);
  }
  const owned = load("src/lib/journal-access.ts", {
    "./staff": {},
    "./staff-security": {},
    "./supabase/service": {},
  });
  const q = dbMock(() => ({ data: null }));
  await assert.rejects(
    owned.ownedJournalPost(q.db, { isAdmin: false, user }, postId),
  );
  assert.ok(
    q.calls[0].filters.some(([k, v]) => k === "owner_id" && v === authorId),
  );
});
test("media is private until referenced by the current published version, and withdrawn media is not publicly available", async () => {
  const old = process.env.BLOG_PUBLISHING_ENABLED;
  process.env.BLOG_PUBLISHING_ENABLED = "true";
  try {
    for (const [published, preview, actor, status] of [
      [false, false, null, 404],
      [true, false, null, 200],
      [false, true, { isAdmin: false, user: { id: authorId } }, 200],
      [false, true, { isAdmin: false, user: { id: "other" } }, 404],
    ]) {
      const f = dbMock((c) => ({
        data:
          c.table === "journal_assets"
            ? {
                id: assetId,
                owner_id: authorId,
                storage_path: "synthetic.webp",
              }
            : c.table === "journal_version_assets"
              ? [{ version_id: "version" }]
              : published
                ? [{ id: postId }]
                : [],
      }));
      f.db.rpc = async () => ({ data: published });
      f.db.storage = {
        from: () => ({
          download: async () => ({ data: new Blob(["synthetic image"]) }),
        }),
      };
      const route = load("src/app/api/journal/media/[id]/route.ts", {
        "@/lib/journal-access": { getJournalActor: async () => actor },
        "@/lib/supabase/service": { createServiceClient: () => f.db },
      });
      const response = await route.GET(
        new NextRequest(
          `https://example.com/api/journal/media/${assetId}${preview ? "?preview=1" : ""}`,
        ),
        { params: Promise.resolve({ id: assetId }) },
      );
      assert.equal(response.status, status);
      if (status === 200) {
        assert.match(response.headers.get("cache-control"), /no-store/);
        if (!preview) assert.equal(response.headers.get("x-robots-tag"), null);
      }
    }
  } finally {
    if (old === undefined) delete process.env.BLOG_PUBLISHING_ENABLED;
    else process.env.BLOG_PUBLISHING_ENABLED = old;
  }
});
test("editor mutation endpoints reject cross-origin/anonymous calls before touching data", async () => {
  let called = false;
  const route = load("src/app/api/editor/posts/[id]/route.ts", {
    "@/lib/journal-access": { getJournalActor: async () => null },
    "@/lib/supabase/service": {
      createServiceClient: () => {
        called = true;
        throw new Error();
      },
    },
    "@/lib/journal-service": {
      mutateJournalPost: () => {
        called = true;
      },
    },
  });
  for (const origin of ["https://evil.example", "https://example.com"]) {
    const r = await route.PATCH(
      new NextRequest("https://example.com/api/editor/posts/" + postId, {
        method: "PATCH",
        headers: { origin },
        body: "{}",
      }),
      { params: Promise.resolve({ id: postId }) },
    );
    assert.ok([403, 404].includes(r.status));
  }
  assert.equal(called, false);
});
test("all original article imports retain their byline, URL and substantive content without publishing them", () => {
  const { draftFor } = require("../scripts/import-journal.cjs");
  const { LEGACY_JOURNAL } = load("src/lib/journal-legacy.ts");
  for (const meta of LEGACY_JOURNAL) {
    const d = draftFor(meta);
    assert.equal(d.slug, meta.slug);
    assert.equal(
      d.author.name,
      meta.slug === "pcos-and-mood" ? "Ira Tiwari" : "Isha Tiwari",
    );
    assert.ok(content.nodeText(d.body).length > 600);
    assert.deepEqual(content.publicationIssues(d), []);
  }
});

test("editor provisioning stores passwords only in Auth, ignores supplied roles, and rolls back failed membership creation", async () => {
  for (const fail of [false, true]) {
    const calls = { auth: [], rows: [], deleted: [] };
    const db = {
      auth: {
        admin: {
          createUser: async (input) => {
            calls.auth.push(input);
            return { data: { user: { id: authorId } } };
          },
          deleteUser: async (id) => {
            calls.deleted.push(id);
            return {};
          },
        },
      },
      from(table) {
        assert.equal(table, "blog_editors");
        const q = {
          select() {
            return q;
          },
          limit: async () => ({ data: [] }),
          insert(row) {
            calls.rows.push(row);
            return q;
          },
          single: async () =>
            fail
              ? { error: { message: "synthetic failure" } }
              : {
                  data: {
                    id: authorId,
                    email: "writer@example.com",
                    full_name: "Writer",
                  },
                },
        };
        return q;
      },
    };
    const route = load("src/app/api/admin/editors/route.ts", {
      "@/lib/admin": { getAdminUser: async () => ({ user: { id: postId } }) },
      "@/lib/supabase/service": { createServiceClient: () => db },
      "@/lib/privacy-audit": {
        auditAccess: async () => {},
        rateLimit: async () => {},
      },
    });
    const password = "synthetic-initial-password";
    const r = await route.POST(
      new NextRequest("https://example.com/api/admin/editors", {
        method: "POST",
        headers: { origin: "https://example.com" },
        body: JSON.stringify({
          name: "Writer",
          email: "WRITER@example.com",
          password,
          role: "admin",
          is_active: false,
        }),
      }),
    );
    assert.equal(r.status, fail ? 503 : 201);
    assert.equal(calls.auth[0].password, password);
    assert.equal(calls.rows[0].password, undefined);
    assert.equal(calls.rows[0].role, undefined);
    assert.equal(calls.rows[0].is_active, undefined);
    assert.equal((await r.text()).includes(password), false);
    assert.deepEqual(calls.deleted, fail ? [authorId] : []);
  }
});

test("editor JSON requests are bounded while streaming and reject invalid objects before mutations", async () => {
  const { readJournalJson } = load("src/lib/journal-request.ts");
  await assert.rejects(
    readJournalJson(
      new Request("https://example.com", {
        method: "POST",
        body: "x".repeat(100),
      }),
      20,
    ),
    (e) => e.status === 413,
  );
  for (const body of ["{", "[]", "null"])
    await assert.rejects(
      readJournalJson(
        new Request("https://example.com", { method: "POST", body }),
        100,
      ),
      (e) => e.status === 400,
    );
  assert.deepEqual(
    await readJournalJson(
      new Request("https://example.com", {
        method: "POST",
        body: '{"title":"safe"}',
      }),
      100,
    ),
    { title: "safe" },
  );
});

test("missing or inaccessible editor pages use not-found handling while database failures remain errors", async () => {
  const { JournalError } = load("src/lib/journal-access.ts");
  for (const file of [
    "src/app/editor/(workspace)/articles/[id]/page.tsx",
    "src/app/editor/(workspace)/preview/[id]/page.tsx",
  ]) {
    for (const status of [404, 503]) {
      const missing = new Error("synthetic not-found boundary"),
        failure = new JournalError("Synthetic unavailable article", status);
      const page = load(file, {
        "next/navigation": {
          notFound: () => {
            throw missing;
          },
          redirect: () => {
            throw new Error("Unexpected redirect");
          },
        },
        "@/lib/journal-access": {
          getJournalActor: async () => ({ user: { id: authorId } }),
          ownedJournalPost: async () => {
            throw failure;
          },
          JournalError,
        },
        "./journal-access": {
          ownedJournalPost: async () => {
            throw failure;
          },
          JournalError,
        },
        "@/lib/supabase/service": { createServiceClient: () => ({}) },
        "./WritingEditor": { WritingEditor: () => null },
        "@/components/journal/ArticleView": { ArticleView: () => null },
        "@/lib/privacy-audit": { auditAccess: async () => {} },
      });
      await assert.rejects(
        page.default({
          params: Promise.resolve({ id: postId }),
          searchParams: Promise.resolve({}),
        }),
        (e) => e === (status === 404 ? missing : failure),
      );
    }
  }
});
