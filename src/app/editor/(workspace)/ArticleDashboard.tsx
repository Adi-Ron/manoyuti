"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
type Row = {
  id: string;
  draft: { title: string; category: string };
  status: string;
  revision: number;
  published_revision: number | null;
  published_slug: string | null;
  updated_at: string;
};
export function ArticleDashboard() {
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>([]),
    [filter, setFilter] = useState("all"),
    [search, setSearch] = useState(""),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    const c = new AbortController();
    fetch("/api/editor/posts", { signal: c.signal, cache: "no-store" })
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error);
        setRows(d.posts);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!c.signal.aborted) setLoading(false);
      });
    return () => c.abort();
  }, []);
  async function create() {
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/editor/posts", { method: "POST" }),
        d = await r.json();
      if (!r.ok) throw new Error(d.error);
      router.push(`/editor/articles/${d.id}`);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "A draft could not be created.",
      );
      setBusy(false);
    }
  }
  const visible = rows.filter(
    (p) =>
      (filter === "all" || p.status === filter) &&
      `${p.draft.title} ${p.draft.category}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  return (
    <>
      <div className="editor-page-heading">
        <div>
          <span className="editor-kicker">Ideas, given a little room</span>
          <h1>Your articles</h1>
          <p>
            A thoughtful draft today. Something helpful for someone tomorrow.
          </p>
        </div>
        <button className="btn" disabled={busy || loading} onClick={create}>
          {busy ? "Creating…" : "+ New article"}
        </button>
      </div>
      <div className="editor-stat-strip">
        {[
          ["all", "All articles"],
          ["draft", "Drafts"],
          ["published", "Published"],
          ["archived", "Archived"],
        ].map(([value, label]) => (
          <button
            key={value}
            aria-pressed={filter === value}
            onClick={() => setFilter(value)}
          >
            <span>{label}</span>
            <strong>
              {rows.filter((p) => value === "all" || p.status === value).length}
            </strong>
          </button>
        ))}
      </div>
      <div className="editor-list-tools">
        <label>
          Search your articles
          <input
            type="search"
            placeholder="Find a title or topic"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <span>
          {visible.length} {visible.length === 1 ? "article" : "articles"}
        </span>
      </div>
      {error && (
        <p className="editor-error" role="alert">
          {error}
        </p>
      )}
      {loading ? (
        <p role="status">Loading articles…</p>
      ) : !visible.length ? (
        <section className="editor-empty">
          <span aria-hidden="true">✎</span>
          <h2>
            {rows.length
              ? "A little more room to explore."
              : "Start with something you know."}
          </h2>
          <p>
            {rows.length
              ? "Try another search or filter."
              : "Your drafts will live here. You can take your time before sharing them."}
          </p>
          {!rows.length && (
            <button
              className="editor-text-button"
              disabled={busy}
              onClick={create}
            >
              Write your first article →
            </button>
          )}
        </section>
      ) : (
        <section className="editor-article-list" aria-label="Your articles">
          {visible.map((p) => (
            <article key={p.id}>
              <div>
                <span className={`editor-status ${p.status}`}>{p.status}</span>
                <span className="editor-list-category">{p.draft.category}</span>
                <h2>
                  <Link href={`/editor/articles/${p.id}`}>
                    {p.draft.title || "Untitled article"}
                  </Link>
                </h2>
                <p>
                  Saved{" "}
                  {new Date(p.updated_at).toLocaleString("en-IN", {
                    timeZone: "Asia/Kolkata",
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}{" "}
                  IST
                  {p.status === "published" &&
                  p.revision !== p.published_revision
                    ? " · Unpublished changes"
                    : ""}
                </p>
              </div>
              <div>
                <Link
                  className="editor-text-button"
                  href={`/editor/articles/${p.id}`}
                >
                  Continue editing →
                </Link>
                {p.status === "published" && p.published_slug && (
                  <Link
                    className="editor-muted-link"
                    href={`/blog/${p.published_slug}`}
                    target="_blank"
                  >
                    View live ↗
                  </Link>
                )}
              </div>
            </article>
          ))}
        </section>
      )}
      <p className="editor-footnote">
        Drafts and previews stay private. Readers see only the version you
        publish.
      </p>
    </>
  );
}
