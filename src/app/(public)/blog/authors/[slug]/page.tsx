import { notFound } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { publicJournalArticles } from "@/lib/journal-public";
import { siteOrigin, escapeJsonLd } from "@/lib/journal-content";
import "@/styles/journal.css";
export const dynamic = "force-dynamic";
async function author(slug: string) {
  const posts = (await publicJournalArticles()).filter(
    (p) => p.draft.author.slug === slug,
  );
  return posts.length
    ? {
        profile: posts.sort(
          (a, b) => Date.parse(b.modifiedAt) - Date.parse(a.modifiedAt),
        )[0].draft.author,
        posts,
      }
    : null;
}
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const a = await author(slug);
  return a
    ? {
        title: a.profile.name,
        description: a.profile.bio,
        alternates: { canonical: `${siteOrigin()}/blog/authors/${slug}` },
      }
    : { robots: { index: false, follow: false } };
}
export default async function AuthorPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const a = await author(slug);
  if (!a) notFound();
  return (
    <section className="journal-author-page">
      <Link href="/blog" className="care-link">
        ← The journal
      </Link>
      <div className="journal-author-box">
        {a.profile.photoId && (
          <Image
            unoptimized
            src={`/api/journal/media/${a.profile.photoId}`}
            alt={a.profile.name}
            width={120}
            height={120}
          />
        )}
        <div>
          <span className="journal-eyebrow">Meet the author</span>
          <h1>{a.profile.name}</h1>
          <p>{a.profile.qualifications}</p>
          <p>{a.profile.bio}</p>
          {a.profile.url && (
            <a href={a.profile.url} target="_blank" rel="noopener noreferrer">
              Professional profile ↗
            </a>
          )}
        </div>
      </div>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: escapeJsonLd({
            "@context": "https://schema.org",
            "@type": "ProfilePage",
            mainEntity: {
              "@type": "Person",
              name: a.profile.name,
              description: a.profile.bio,
              jobTitle: a.profile.qualifications,
              url: `${siteOrigin()}/blog/authors/${slug}`,
              ...(a.profile.url ? { sameAs: [a.profile.url] } : {}),
            },
          }),
        }}
      />
      <h2>Articles by {a.profile.name}</h2>
      {a.posts.map((p) => (
        <article className="journal-author-post" key={p.id}>
          <h3>
            <Link href={`/blog/${p.slug}`}>{p.draft.title}</Link>
          </h3>
          <p>{p.draft.excerpt}</p>
        </article>
      ))}
    </section>
  );
}
