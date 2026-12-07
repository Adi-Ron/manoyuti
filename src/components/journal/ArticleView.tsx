import Image from "next/image";
import Link from "next/link";
import type { RichNode, JournalDraft } from "@/lib/journal-content";
import { nodeText, readingMinutes } from "@/lib/journal-content";
import { BlogAudioPlayer } from "@/components/ui/BlogAudioPlayer";
import "@/styles/journal.css";
function ContentNode({
  node,
  preview = false,
  index = 0,
}: {
  node: RichNode;
  preview?: boolean;
  index?: number;
}) {
  const children = node.content?.map((child, i) => (
    <ContentNode key={i} node={child} preview={preview} index={i} />
  ));
  switch (node.type) {
    case "text": {
      let content: React.ReactNode = node.text;
      for (const m of node.marks || [])
        content =
          m.type === "bold" ? (
            <strong>{content}</strong>
          ) : m.type === "italic" ? (
            <em>{content}</em>
          ) : m.type === "strike" ? (
            <s>{content}</s>
          ) : m.type === "underline" ? (
            <u>{content}</u>
          ) : m.type === "code" ? (
            <code>{content}</code>
          ) : m.type === "link" ? (
            <a href={String(m.attrs?.href)} rel="noopener noreferrer">
              {content}
            </a>
          ) : (
            content
          );
      return <>{content}</>;
    }
    case "doc":
      return <>{children}</>;
    case "paragraph":
      return <p>{children}</p>;
    case "heading":
      return node.attrs?.level === 3 ? (
        <h3>{children}</h3>
      ) : (
        <h2>{children}</h2>
      );
    case "bulletList":
      return <ul>{children}</ul>;
    case "orderedList":
      return <ol>{children}</ol>;
    case "listItem":
      return <li>{children}</li>;
    case "blockquote":
      return <blockquote>{children}</blockquote>;
    case "horizontalRule":
      return <hr />;
    case "hardBreak":
      return <br />;
    case "image":
      return (
        <figure>
          <Image
            unoptimized
            src={`${node.attrs?.src}${preview ? "?preview=1" : ""}`}
            alt={String(node.attrs?.alt || "")}
            width={1400}
            height={900}
            className="journal-body-image"
          />
        </figure>
      );
    default:
      return null;
  }
}
export function ArticleView({
  draft: d,
  publishedAt,
  modifiedAt,
  preview = false,
}: {
  draft: JournalDraft;
  publishedAt?: string;
  modifiedAt?: string;
  preview?: boolean;
}) {
  const date = (v: string) =>
    new Date(v).toLocaleDateString("en-IN", {
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "Asia/Kolkata",
    });
  const media = (id: string) =>
    `/api/journal/media/${id}${preview ? "?preview=1" : ""}`;
  return (
    <article className="journal-article" lang={d.language}>
      <header className="journal-article-head">
        <Link href="/blog" className="care-link">
          ← The journal
        </Link>
        <div className="journal-eyebrow">{d.category}</div>
        <h1>{d.title || "Your article title"}</h1>
        <p className="journal-deck">{d.excerpt}</p>
        <div className="journal-byline">
          <span>
            {d.author.slug ? (
              <Link href={`/blog/authors/${d.author.slug}`}>
                {d.author.name}
              </Link>
            ) : (
              d.author.name || "Author"
            )}
          </span>
          <span>{readingMinutes(d)} min read</span>
          {publishedAt && (
            <time dateTime={publishedAt}>{date(publishedAt)}</time>
          )}
          {modifiedAt && publishedAt && modifiedAt !== publishedAt && (
            <span>Updated {date(modifiedAt)}</span>
          )}
        </div>
        {d.coverId && (
          <figure className="journal-cover">
            <Image
              unoptimized
              src={media(d.coverId)}
              alt={d.coverAlt}
              width={1400}
              height={800}
              priority
            />
            {(d.coverCaption || d.coverCredit) && (
              <figcaption>
                {d.coverCaption}
                {d.coverCaption && d.coverCredit ? " · " : ""}
                {d.coverCredit}
              </figcaption>
            )}
          </figure>
        )}
      </header>
      <div className="journal-reading">
        <BlogAudioPlayer
          title={d.title}
          readTime={`${readingMinutes(d)} min read`}
          textToRead={nodeText(d.body)}
        />
        {d.summary && (
          <aside className="journal-summary">
            <span className="journal-eyebrow">At a glance</span>
            <p>{d.summary}</p>
          </aside>
        )}
        {d.takeaways.length > 0 && (
          <section className="journal-takeaways">
            <h2>Key takeaways</h2>
            <ul>
              {d.takeaways.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </section>
        )}
        <div className="journal-prose">
          <ContentNode node={d.body} preview={preview} />
        </div>
        {d.faqs.length > 0 && (
          <section className="journal-faq">
            <h2>Questions you may have</h2>
            {d.faqs.map((f, i) => (
              <div key={i}>
                <h3>{f.question}</h3>
                <p>{f.answer}</p>
              </div>
            ))}
          </section>
        )}
        {d.references.length > 0 && (
          <section className="journal-references">
            <h2>Sources &amp; further reading</h2>
            <ol>
              {d.references.map((r, i) => (
                <li key={i}>
                  <a href={r.url} target="_blank" rel="noopener noreferrer">
                    {r.title}
                  </a>
                  {r.publisher && <span> · {r.publisher}</span>}
                  {r.date && <span> · {r.date}</span>}
                </li>
              ))}
            </ol>
          </section>
        )}
        <footer className="journal-author-box">
          {d.author.photoId && (
            <Image
              unoptimized
              src={media(d.author.photoId)}
              alt={d.author.name}
              width={72}
              height={72}
            />
          )}
          <div>
            <span className="journal-eyebrow">About the author</span>
            <h2>{d.author.name}</h2>
            <p>{d.author.qualifications}</p>
            <p>{d.author.bio}</p>
            {d.author.url && (
              <a href={d.author.url} target="_blank" rel="noopener noreferrer">
                Professional profile ↗
              </a>
            )}
          </div>
        </footer>
        {(d.audience || d.city || d.region || d.country) && (
          <p className="journal-context">
            {d.audience && <>Written for {d.audience}. </>}
            {[d.city, d.region, d.country].filter(Boolean).join(", ")}
          </p>
        )}
        <p className="journal-disclaimer">
          For general understanding. This article does not replace individual
          assessment or care.
        </p>
        {d.related.length > 0 && (
          <section className="journal-related">
            <h2>Continue reading</h2>
            {d.related.map((slug) => (
              <Link key={slug} href={`/blog/${slug}`}>
                {slug.replaceAll("-", " ")} →
              </Link>
            ))}
          </section>
        )}
      </div>
    </article>
  );
}
