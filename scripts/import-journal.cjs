/* Owner-run, idempotent import. Default is a dry run: node scripts/import-journal.cjs
   Apply after SQL: node scripts/import-journal.cjs --apply --owner=<admin Auth UUID>
   Reads credentials locally. Never prints keys or private account details. */
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");
const { loadEnvConfig } = require("@next/env");
const { createClient } = require("@supabase/supabase-js");
loadEnvConfig(process.cwd());
function source(name) {
  const filename = path.resolve(__dirname, "../src/lib", name + ".ts");
  const mod = new Module(filename, module);
  mod.paths = module.paths;
  mod._compile(
    ts.transpileModule(fs.readFileSync(filename, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText,
    filename,
  );
  return mod.exports;
}
const { emptyJournalDraft, validateJournalDraft, nodeText, JOURNAL_UUID } =
  source("journal-content");
const { LEGACY_JOURNAL } = source("journal-legacy");
function name(n) {
  return ts.isJsxElement(n)
    ? n.openingElement.tagName.getText()
    : ts.isJsxSelfClosingElement(n)
      ? n.tagName.getText()
      : "";
}
function children(n) {
  return ts.isJsxElement(n) || ts.isJsxFragment(n) ? n.children : [];
}
function attr(n, key) {
  const attrs = ts.isJsxElement(n)
    ? n.openingElement.attributes.properties
    : [];
  const v = attrs.find((a) => a.name?.getText() === key)?.initializer;
  return v && ts.isStringLiteral(v) ? v.text : "";
}
function inline(n, marks = []) {
  if (ts.isJsxText(n)) {
    const text = n.text.replace(/\s+/g, " ");
    return text.trim()
      ? [{ type: "text", text, ...(marks.length ? { marks } : {}) }]
      : [];
  }
  if (ts.isJsxExpression(n)) {
    const e = n.expression;
    if (e && ts.isStringLiteral(e))
      return [
        { type: "text", text: e.text, ...(marks.length ? { marks } : {}) },
      ];
    return [];
  }
  const tag = name(n);
  if (tag === "br") return [{ type: "hardBreak" }];
  const mark = {
    strong: "bold",
    b: "bold",
    em: "italic",
    i: "italic",
    code: "code",
  }[tag];
  const next = mark
    ? [...marks, { type: mark }]
    : ["a", "Link"].includes(tag) && attr(n, "href")
      ? [...marks, { type: "link", attrs: { href: attr(n, "href") } }]
      : marks;
  return children(n).flatMap((c) => inline(c, next));
}
function blocks(n) {
  const tag = name(n);
  if (["BlogAudioPlayer", "script", "style"].includes(tag)) return [];
  if (["p", "h2", "h3", "h4"].includes(tag))
    return [
      {
        type: tag === "p" ? "paragraph" : "heading",
        ...(tag === "p" ? {} : { attrs: { level: tag === "h2" ? 2 : 3 } }),
        content: inline(n),
      },
    ];
  if (["ul", "ol"].includes(tag))
    return [
      {
        type: tag === "ul" ? "bulletList" : "orderedList",
        content: children(n)
          .filter((c) => name(c) === "li")
          .map((li) => ({
            type: "listItem",
            content: [{ type: "paragraph", content: inline(li) }],
          })),
      },
    ];
  if (tag === "blockquote")
    return [
      {
        type: "blockquote",
        content: children(n).flatMap(blocks).length
          ? children(n).flatMap(blocks)
          : [{ type: "paragraph", content: inline(n) }],
      },
    ];
  if (
    ["Link", "a", "span", "strong", "em", "b", "i", "code"].includes(tag) ||
    ts.isJsxText(n) ||
    ts.isJsxExpression(n)
  ) {
    const content = inline(n);
    return content.length ? [{ type: "paragraph", content }] : [];
  }
  return children(n).flatMap(blocks);
}
function find(root, predicate) {
  if (predicate(root)) return root;
  return ts.forEachChild(root, (c) => find(c, predicate));
}
function draftFor(meta) {
  const filename = path.resolve(
    __dirname,
    "../src/app/(public)/blog",
    meta.slug,
    "page.tsx",
  );
  const file = ts.createSourceFile(
    filename,
    fs.readFileSync(filename, "utf8"),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const article = find(file, (n) => name(n) === "article");
  if (!article) throw new Error(`Missing article source: ${meta.slug}`);
  const heading = find(file, (n) => name(n) === "h1");
  const byline = find(
    file,
    (n) =>
      name(n) === "p" &&
      inline(n)
        .map((x) => x.text || "")
        .join("")
        .includes("Written by"),
  );
  const author = byline && find(byline, (n) => name(n) === "strong");
  if (!author)
    throw new Error(`Review the original byline before importing ${meta.slug}`);
  const bylineText = inline(byline)
    .map((n) => n.text || "")
    .join("")
    .replace(/\s+/g, " ")
    .trim();
  const authorName = inline(author)
    .map((n) => n.text || "")
    .join("")
    .trim();
  const d = emptyJournalDraft({
    name: authorName,
    qualifications: bylineText.split("·").slice(1).join("·").trim(),
  });
  Object.assign(d, {
    title: inline(heading)
      .map((n) => n.text || "")
      .join("")
      .trim(),
    slug: meta.slug,
    excerpt: meta.desc,
    category: meta.category,
    seoDescription: meta.desc,
    body: { type: "doc", content: children(article).flatMap(blocks) },
  });
  const valid = validateJournalDraft(d);
  if (nodeText(valid.body).length < 100)
    throw new Error("Import lost article text.");
  const originalText = inline(article)
    .map((n) => n.text || "")
    .join("")
    .replace(/\s/g, "");
  if (nodeText(valid.body).replace(/\s/g, "") !== originalText)
    throw new Error(
      `Review the source conversion for ${meta.slug}: visible article text differs.`,
    );
  return valid;
}
async function main() {
  const drafts = LEGACY_JOURNAL.map(draftFor);
  for (const d of drafts)
    console.log(
      `Prepared ${d.slug}: ${nodeText(d.body).split(/\s+/).length} words; original byline retained.`,
    );
  if (!process.argv.includes("--apply")) {
    console.log("Dry run complete. No database changes.");
    return;
  }
  const owner = process.argv.find((a) => a.startsWith("--owner="))?.slice(8);
  if (!owner || !JOURNAL_UUID.test(owner))
    throw new Error("Supply --owner=<administrator Auth UUID>.");
  const db = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  for (const d of drafts) {
    const r = await db.rpc("journal_import_legacy", {
      p_actor: owner,
      p_slug: d.slug,
      p_payload: d,
    });
    if (r.error)
      throw new Error(
        `Import unavailable for ${d.slug}. Check the migration and administrator UUID.`,
      );
    console.log(`Imported or already present: ${d.slug}`);
  }
  console.log(
    "Original pages remain live. Review drafts in /editor before publishing.",
  );
}
if (require.main === module)
  main().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
module.exports = { draftFor, blocks, inline };
