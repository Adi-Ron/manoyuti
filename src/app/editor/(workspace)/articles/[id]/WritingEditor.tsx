"use client";
import { useEffect, useState, useId } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  publicationIssues,
  readingMinutes,
  slugify,
  type JournalDraft,
  type AuthorCredit,
} from "@/lib/journal-content";
const RichTextEditor = dynamic(
  () => import("./RichTextEditor").then((m) => m.RichTextEditor),
  {
    ssr: false,
    loading: () => <p role="status">Opening the writing editor…</p>,
  },
);
type Post = {
  id: string;
  draft: JournalDraft;
  revision: number;
  published_revision: number | null;
  published_slug: string | null;
  status: string;
  updated_at: string;
};
type Version = {
  id: string;
  revision: number;
  action: string;
  created_at: string;
};
export function WritingEditor({
  initial,
  initialVersions,
  author,
  publishingEnabled,
}: {
  initial: Post;
  initialVersions: Version[];
  author: AuthorCredit | null;
  publishingEnabled: boolean;
}) {
  const router = useRouter(),
    prefix = useId();
  const [post, setPost] = useState(initial),
    [draft, setDraft] = useState(initial.draft),
    [saved, setSaved] = useState(JSON.stringify(initial.draft)),
    [tab, setTab] = useState("article"),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [failed, setFailed] = useState(false),
    [versions, setVersions] = useState(initialVersions),
    [editorKey, setEditorKey] = useState(0),
    [listInputs, setListInputs] = useState({
      tags: initial.draft.tags.join(", "),
      takeaways: initial.draft.takeaways.join("\n"),
      related: initial.draft.related.join(", "),
    });
  const merged = {
    ...draft,
    tags: listInputs.tags
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    takeaways: listInputs.takeaways
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean),
    related: listInputs.related
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  };
  const dirty = JSON.stringify(merged) !== saved,
    issues = publicationIssues(merged);
  useEffect(() => {
    if (!dirty) return;
    const leave = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    const navigate = (e: MouseEvent) => {
      const target = (e.target as HTMLElement).closest("a");
      if (
        !target ||
        target.target === "_blank" ||
        !target.href ||
        target.href.startsWith("javascript:")
      )
        return;
      const url = new URL(target.href);
      if (
        url.origin === location.origin &&
        url.pathname !== location.pathname &&
        !window.confirm("You have unsaved changes. Leave without saving?")
      ) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", leave);
    document.addEventListener("click", navigate, true);
    return () => {
      window.removeEventListener("beforeunload", leave);
      document.removeEventListener("click", navigate, true);
    };
  }, [dirty]);
  const update = <K extends keyof JournalDraft>(
    key: K,
    value: JournalDraft[K],
  ) => setDraft((d) => ({ ...d, [key]: value }));
  async function api(
    action: string,
    current: Post,
    body: Record<string, unknown> = {},
  ) {
    const r = await fetch(`/api/editor/posts/${post.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, revision: current.revision, ...body }),
      }),
      d = await r.json();
    if (!r.ok) throw new Error(d.error);
    return d.post as Post;
  }
  function apply(p: Post) {
    setPost(p);
    setDraft(p.draft);
    setSaved(JSON.stringify(p.draft));
    setListInputs({
      tags: p.draft.tags.join(", "),
      takeaways: p.draft.takeaways.join("\n"),
      related: p.draft.related.join(", "),
    });
  }
  async function perform(action: string, versionId?: string) {
    if (busy) return;
    if (
      action === "restore" &&
      dirty &&
      !window.confirm(
        "Restore this version as a draft? Your unsaved changes will be replaced.",
      )
    )
      return;
    if (
      action === "unpublish" &&
      !window.confirm(
        "Remove this article from the public journal? Its drafts and history will be kept.",
      )
    )
      return;
    if (action === "publish" && issues.length) {
      setFailed(true);
      setMessage("Before publishing: " + issues.join(" "));
      return;
    }
    setBusy(true);
    setFailed(false);
    setMessage("");
    try {
      let current = post;
      if (dirty && !["restore", "unpublish", "archive"].includes(action))
        current = await api("save", current, { draft: merged });
      if (action === "save" || action === "preview") {
        if (!dirty && action === "save") {
          setMessage("Your draft is already saved.");
          return;
        }
      } else
        current = await api(
          action,
          current,
          action === "restore" ? { versionId } : {},
        );
      apply(current);
      if (action === "restore") setEditorKey((k) => k + 1);
      setMessage(
        action === "publish"
          ? publishingEnabled
            ? "Published. The live journal, article metadata, sitemap and feed now use this version."
            : "Publication saved. The journal is awaiting its one-time launch setup; this article is not public yet."
          : action === "unpublish"
            ? "Unpublished. Readers can no longer open this article."
            : action === "restore"
              ? "Version restored as a private draft. Publish it when you’re ready."
              : action === "archive"
                ? "Article archived. Its history is kept."
                : "Draft saved.",
      );
      const response = await fetch(`/api/editor/posts/${post.id}`, {
        cache: "no-store",
      });
      if (response.ok) setVersions((await response.json()).versions);
      if (action === "preview") router.push(`/editor/preview/${post.id}`);
    } catch (e) {
      setFailed(true);
      setMessage(
        e instanceof Error ? e.message : "The article could not be saved.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function upload(kind: "coverId" | "socialImageId", file: File) {
    setBusy(true);
    setMessage("");
    try {
      const f = new FormData();
      f.set("file", file);
      const r = await fetch("/api/editor/media", { method: "POST", body: f }),
        d = await r.json();
      if (!r.ok) throw new Error(d.error);
      update(kind, d.id);
      setMessage(
        "Image uploaded privately. Add its alt text, then save your draft.",
      );
      setFailed(false);
    } catch (e) {
      setFailed(true);
      setMessage(e instanceof Error ? e.message : "Image upload failed.");
    } finally {
      setBusy(false);
    }
  }
  function field(
    key: keyof JournalDraft,
    label: string,
    help = "",
    multiline = false,
  ) {
    const id = `${prefix}-${key}`;
    return (
      <div className="editor-field" key={key}>
        <label htmlFor={id}>{label}</label>
        {multiline ? (
          <textarea
            id={id}
            value={String(draft[key])}
            rows={3}
            onChange={(e) => update(key, e.target.value as never)}
          />
        ) : (
          <input
            id={id}
            value={String(draft[key])}
            onChange={(e) => update(key, e.target.value as never)}
          />
        )}{" "}
        {help && <small>{help}</small>}
      </div>
    );
  }
  function imageField(
    kind: "coverId" | "socialImageId",
    alt: "coverAlt" | "socialAlt",
    label: string,
  ) {
    return (
      <section className="editor-image-field">
        <h3>{label}</h3>
        {draft[kind] && (
          <div className="editor-image-preview">
            <Image
              unoptimized
              src={`/api/journal/media/${draft[kind]}?preview=1`}
              alt={draft[alt] || label}
              width={700}
              height={390}
            />
            <button
              className="editor-text-button"
              type="button"
              onClick={() => update(kind, "")}
            >
              Remove image
            </button>
          </div>
        )}
        <label className="editor-upload">
          Choose image
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) upload(kind, f);
              e.target.value = "";
            }}
          />
        </label>
        {field(
          alt,
          "Image description (alt text)",
          "Describe what a reader should understand from the image.",
        )}
      </section>
    );
  }
  return (
    <>
      {!publishingEnabled && (
        <p className="editor-success" role="status">
          The writing room is ready for preparation. Public publishing is
          awaiting the one-time journal activation.
        </p>
      )}
      <div className="editor-writing-top">
        <div>
          <Link className="editor-muted-link" href="/editor">
            ← All articles
          </Link>
          <span
            className={`editor-save-status ${dirty ? "unsaved" : ""}`}
            role="status"
          >
            {busy
              ? "Working…"
              : dirty
                ? "Unsaved changes"
                : "All changes saved"}
          </span>
        </div>
        <div className="editor-writing-actions">
          <button
            className="editor-secondary"
            type="button"
            disabled={busy}
            onClick={() => perform("preview")}
          >
            Preview
          </button>
          <button
            className="editor-secondary"
            type="button"
            disabled={busy}
            onClick={() => perform("save")}
          >
            Save draft
          </button>
          <button
            className="btn"
            type="button"
            disabled={busy}
            onClick={() => perform("publish")}
          >
            {post.status === "published" ? "Publish update" : "Publish article"}{" "}
            →
          </button>
        </div>
      </div>
      {message && (
        <p
          className={failed ? "editor-error" : "editor-success"}
          role={failed ? "alert" : "status"}
        >
          {message}
        </p>
      )}
      <div className="editor-writing-grid">
        <fieldset disabled={busy} className="editor-manuscript">
          <legend className="sr-only">Article draft</legend>
          <div className="editor-title-field">
            <label htmlFor={`${prefix}-title`}>Article title</label>
            <textarea
              id={`${prefix}-title`}
              placeholder="What would you like to share?"
              value={draft.title}
              maxLength={180}
              rows={2}
              onChange={(e) => {
                const title = e.target.value;
                setDraft((d) => ({
                  ...d,
                  title,
                  slug:
                    d.slug === slugify(d.title)
                      ? slugify(title)
                      : d.slug || slugify(title),
                }));
              }}
            />
          </div>
          <nav className="editor-tabs" aria-label="Article settings">
            {[
              ["article", "Write"],
              ["search", "Search & sharing"],
              ["context", "Sources & context"],
            ].map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={tab === value}
                onClick={() => setTab(value)}
              >
                {label}
              </button>
            ))}
          </nav>
          {tab === "article" ? (
            <>
              <div className="editor-field-row">
                {field("category", "Category")}
                {field("language", "Language", "For example en-IN or hi-IN.")}
              </div>
              {field(
                "excerpt",
                "Short introduction",
                "Shown in the journal and article preview.",
                true,
              )}
              <div className="editor-section-heading">
                <h2>Your article</h2>
                <span>{readingMinutes(merged)} min read</span>
              </div>
              <RichTextEditor
                key={editorKey}
                value={draft.body}
                disabled={busy}
                onChange={(value) => update("body", value)}
              />
              {imageField("coverId", "coverAlt", "Cover image")}
              {field("coverCaption", "Cover caption")}
              {field("coverCredit", "Image credit")}
              <div className="editor-field">
                <label htmlFor={`${prefix}-tags`}>Topics</label>
                <input
                  id={`${prefix}-tags`}
                  placeholder="Anxiety, relationships, wellbeing"
                  value={listInputs.tags}
                  onChange={(e) =>
                    setListInputs((s) => ({ ...s, tags: e.target.value }))
                  }
                />
                <small>
                  Separate topics with commas. These help organize the journal.
                </small>
              </div>
            </>
          ) : tab === "search" ? (
            <>
              <h2>How your article appears in search</h2>
              {field(
                "slug",
                "Article address",
                "Lowercase words separated by hyphens. Changing a published address preserves a redirect from the old one.",
              )}
              {field(
                "seoTitle",
                "Search title",
                "Use a clear, specific title. A shorter title is easier to scan.",
              )}
              {field(
                "seoDescription",
                "Search description",
                "Describe what the article helps a reader understand.",
                true,
              )}
              {field(
                "canonical",
                "Canonical URL override (optional)",
                "Leave blank to use this article’s own address.",
              )}
              {field("intendedQuestion", "The question this article answers")}
              <label className="editor-checkbox">
                <input
                  type="checkbox"
                  checked={draft.noindex}
                  onChange={(e) => update("noindex", e.target.checked)}
                />
                Keep this article out of search indexing
              </label>
              <h2>Social sharing</h2>
              {field(
                "socialTitle",
                "Social title (optional)",
                "Defaults to the article title.",
              )}
              {field(
                "socialDescription",
                "Social description (optional)",
                "Defaults to the article introduction.",
                true,
              )}
              {imageField(
                "socialImageId",
                "socialAlt",
                "Social sharing image (optional)",
              )}
            </>
          ) : (
            <>
              <h2>Help readers understand the context</h2>
              {field(
                "summary",
                "At-a-glance summary",
                "A concise, useful summary that appears on the article.",
                true,
              )}
              <div className="editor-field">
                <label htmlFor={`${prefix}-takeaways`}>Key takeaways</label>
                <textarea
                  id={`${prefix}-takeaways`}
                  rows={5}
                  placeholder="One takeaway per line"
                  value={listInputs.takeaways}
                  onChange={(e) =>
                    setListInputs((s) => ({ ...s, takeaways: e.target.value }))
                  }
                />
              </div>
              {field("audience", "Who this is for")}
              <div className="editor-field-row">
                {field("city", "Relevant city (optional)")}
                {field("region", "Region or state (optional)")}
                {field("country", "Country (optional)")}
              </div>
              <section className="editor-repeating">
                <div className="editor-section-heading">
                  <h2>Questions &amp; answers</h2>
                  <button
                    type="button"
                    className="editor-text-button"
                    disabled={draft.faqs.length >= 15}
                    onClick={() =>
                      update("faqs", [
                        ...draft.faqs,
                        { question: "", answer: "" },
                      ])
                    }
                  >
                    + Add question
                  </button>
                </div>
                {draft.faqs.map((f, i) => (
                  <div className="editor-repeat-card" key={i}>
                    <label>
                      Question {i + 1}
                      <input
                        value={f.question}
                        onChange={(e) =>
                          update(
                            "faqs",
                            draft.faqs.map((x, j) =>
                              j === i ? { ...x, question: e.target.value } : x,
                            ),
                          )
                        }
                      />
                    </label>
                    <label>
                      Answer
                      <textarea
                        rows={3}
                        value={f.answer}
                        onChange={(e) =>
                          update(
                            "faqs",
                            draft.faqs.map((x, j) =>
                              j === i ? { ...x, answer: e.target.value } : x,
                            ),
                          )
                        }
                      />
                    </label>
                    <button
                      type="button"
                      className="editor-text-button"
                      onClick={() =>
                        update(
                          "faqs",
                          draft.faqs.filter((_, j) => j !== i),
                        )
                      }
                    >
                      Remove question
                    </button>
                  </div>
                ))}
              </section>
              <section className="editor-repeating">
                <div className="editor-section-heading">
                  <h2>Sources &amp; references</h2>
                  <button
                    type="button"
                    className="editor-text-button"
                    disabled={draft.references.length >= 50}
                    onClick={() =>
                      update("references", [
                        ...draft.references,
                        { title: "", url: "", publisher: "", date: "" },
                      ])
                    }
                  >
                    + Add source
                  </button>
                </div>
                {draft.references.map((r, i) => (
                  <div className="editor-repeat-card" key={i}>
                    {(["title", "url", "publisher", "date"] as const).map(
                      (key) => (
                        <label key={key}>
                          {
                            {
                              title: "Source title",
                              url: "Source URL",
                              publisher: "Publisher / journal",
                              date: "Publication date (optional)",
                            }[key]
                          }
                          <input
                            type={
                              key === "date"
                                ? "date"
                                : key === "url"
                                  ? "url"
                                  : "text"
                            }
                            value={r[key]}
                            onChange={(e) =>
                              update(
                                "references",
                                draft.references.map((v, j) =>
                                  j === i ? { ...v, [key]: e.target.value } : v,
                                ),
                              )
                            }
                          />
                        </label>
                      ),
                    )}
                    <button
                      type="button"
                      className="editor-text-button"
                      onClick={() =>
                        update(
                          "references",
                          draft.references.filter((_, j) => j !== i),
                        )
                      }
                    >
                      Remove source
                    </button>
                  </div>
                ))}
              </section>
              <div className="editor-field">
                <label htmlFor={`${prefix}-related`}>
                  Related article addresses
                </label>
                <input
                  id={`${prefix}-related`}
                  placeholder="exam-stress-and-sleep, pcos-and-mood"
                  value={listInputs.related}
                  onChange={(e) =>
                    setListInputs((s) => ({ ...s, related: e.target.value }))
                  }
                />
                <small>Separate existing article slugs with commas.</small>
              </div>
            </>
          )}
        </fieldset>
        <aside className="editor-publishing">
          <section className="editor-panel">
            <span className="editor-kicker">Ready when you are</span>
            <h2>Publication check</h2>
            <p className={`editor-status ${post.status}`}>{post.status}</p>
            {issues.length ? (
              <ul className="editor-checklist">
                {issues.map((i) => (
                  <li key={i}>{i}</li>
                ))}
              </ul>
            ) : (
              <p className="editor-ready">
                The required fields are ready. Preview the article and check its
                sources before publishing.
              </p>
            )}
            <p className="editor-footnote">
              Search and AI visibility depend on useful, accurate content. These
              fields do not guarantee rankings or citations.
            </p>
            {post.status === "published" && post.published_slug && (
              <>
                <Link
                  href={`/blog/${post.published_slug}`}
                  target="_blank"
                  className="editor-text-button"
                >
                  View live article ↗
                </Link>
                <button
                  type="button"
                  className="editor-muted-link"
                  disabled={busy}
                  onClick={() => perform("unpublish")}
                >
                  Unpublish article
                </button>
              </>
            )}
            {post.status !== "published" && (
              <button
                className="editor-muted-link"
                type="button"
                disabled={busy}
                onClick={() => perform("archive")}
              >
                Archive article
              </button>
            )}
          </section>
          <section className="editor-panel editor-search-preview">
            <span className="editor-kicker">Search preview</span>
            <small>manoyuti · /blog/{draft.slug || "your-article"}</small>
            <h3>{draft.seoTitle || draft.title || "Your search title"}</h3>
            <p>
              {draft.seoDescription ||
                draft.excerpt ||
                "A helpful introduction to your article will appear here."}
            </p>
          </section>
          <section className="editor-panel">
            <h2>Author credit</h2>
            <strong>{draft.author.name || "Add an author"}</strong>
            {!author && (
              <fieldset disabled={busy} className="editor-author-fields">
                <legend>Public byline</legend>
                {(["name", "qualifications", "bio", "url"] as const).map(
                  (key) => (
                    <label key={key}>
                      {
                        {
                          name: "Author name",
                          qualifications: "Qualifications",
                          bio: "Author biography",
                          url: "Public profile URL",
                        }[key]
                      }
                      <input
                        value={draft.author[key]}
                        onChange={(e) =>
                          update("author", {
                            ...draft.author,
                            [key]: e.target.value,
                          })
                        }
                      />
                    </label>
                  ),
                )}
              </fieldset>
            )}
            <p>{draft.author.qualifications}</p>
            {author && (
              <button
                className="editor-text-button"
                type="button"
                disabled={busy}
                onClick={() => update("author", author)}
              >
                Refresh from my profile
              </button>
            )}
            <Link className="editor-muted-link" href="/editor/profile">
              Edit public profile →
            </Link>
          </section>
          <section className="editor-panel">
            <h2>Version history</h2>
            <p className="editor-footnote">
              Restoring a version creates a new private draft.
            </p>
            {!versions.length ? (
              <p>No saved versions yet.</p>
            ) : (
              versions.map((v) => (
                <div className="editor-version" key={v.id}>
                  <span>
                    Version {v.revision} · {v.action}
                  </span>
                  <small>
                    {new Date(v.created_at).toLocaleDateString("en-IN", {
                      timeZone: "Asia/Kolkata",
                    })}
                  </small>
                  <div>
                    <Link
                      href={`/editor/preview/${post.id}?version=${v.id}`}
                      target="_blank"
                    >
                      View
                    </Link>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => perform("restore", v.id)}
                    >
                      Restore
                    </button>
                  </div>
                </div>
              ))
            )}
          </section>
        </aside>
      </div>
    </>
  );
}
