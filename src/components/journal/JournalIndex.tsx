"use client";
import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import type { BlogPostMeta } from "@/lib/journal-legacy";
import "@/styles/journal.css";
export type JournalCard = BlogPostMeta & {
  coverId?: string;
  coverAlt?: string;
  author?: string;
};
export function JournalIndex({ posts }: { posts: JournalCard[] }) {
  const [category, setCategory] = useState("All"),
    [search, setSearch] = useState("");
  const categories = [
    "All",
    ...Array.from(new Set(posts.map((p) => p.category))),
  ];
  const visible = posts.filter(
    (p) =>
      (category === "All" || p.category === category) &&
      `${p.title} ${p.desc}`.toLowerCase().includes(search.toLowerCase()),
  );
  return (
    <>
      <section className="care-hero" aria-labelledby="journal-title">
        <div className="wrap care-hero-grid">
          <div className="care-intro">
            <span className="care-kicker">The Manoyuti journal</span>
            <h1 id="journal-title">
              A little understanding can go a long way.
            </h1>
            <p className="care-lead">
              Thoughtful reads on mental health, relationships and everyday
              wellbeing, grounded in psychological research.
            </p>
          </div>
          <div className="care-hero-note">
            <span className="care-kicker">At your own pace</span>
            <p>
              Read quietly, listen to an article, or find a topic that meets you
              where you are.
            </p>
            <Link className="care-link" href="/blog/feed.xml">
              Subscribe with RSS →
            </Link>
          </div>
        </div>
      </section>
      <section className="care-section">
        <div className="wrap">
          <label className="journal-search">
            Find something to read
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search the journal"
            />
          </label>
          <div
            className="care-filters"
            role="group"
            aria-label="Filter articles"
          >
            {categories.map((c) => (
              <button
                key={c}
                aria-pressed={category === c}
                onClick={() => setCategory(c)}
              >
                {c}
              </button>
            ))}
          </div>
          <p className="care-result-count" role="status">
            {visible.length} {visible.length === 1 ? "article" : "articles"} to
            explore
          </p>
          <div className="care-grid care-grid-three">
            {visible.map((p) => (
              <article key={p.slug} className="care-card care-journal-card">
                {p.coverId && (
                  <Image
                    unoptimized
                    src={`/api/journal/media/${p.coverId}`}
                    width={600}
                    height={350}
                    alt={p.coverAlt || ""}
                    className="journal-card-image"
                  />
                )}
                <span className="care-kicker">{p.category}</span>
                <h2>
                  <Link href={`/blog/${p.slug}`}>{p.title}</Link>
                </h2>
                <p>{p.desc}</p>
                {p.author && (
                  <span className="care-card-meta">By {p.author}</span>
                )}
                <div className="care-card-footer">
                  <span className="care-card-meta">
                    {p.readTime} · {p.published}
                  </span>
                  <Link
                    href={`/blog/${p.slug}`}
                    className="care-link"
                    aria-label={`Read ${p.title}`}
                  >
                    Read article →
                  </Link>
                </div>
              </article>
            ))}
          </div>
          {!visible.length && (
            <p>No articles match that search. Try another topic.</p>
          )}
        </div>
      </section>
    </>
  );
}
