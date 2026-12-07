import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { resolveJournalSlug } from "@/lib/journal-public";
import { articleMetadata, articleStructuredData } from "@/lib/journal-seo";
import { escapeJsonLd } from "@/lib/journal-content";
import { ArticleView } from "./ArticleView";
export async function legacyArticleMetadata(slug: string, metadata: Metadata) {
  const r = await resolveJournalSlug(slug);
  return r.kind === "article"
    ? articleMetadata(r.article)
    : r.kind === "legacy"
      ? metadata
      : { robots: { index: false, follow: false } };
}
export async function LegacyArticle({
  slug,
  children,
}: {
  slug: string;
  children: React.ReactNode;
}) {
  const r = await resolveJournalSlug(slug);
  if (r.kind === "legacy") return <>{children}</>;
  if (r.kind === "redirect") permanentRedirect(`/blog/${r.slug}`);
  if (r.kind === "missing") notFound();
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: escapeJsonLd(articleStructuredData(r.article)),
        }}
      />
      <ArticleView
        draft={r.article.draft}
        publishedAt={r.article.publishedAt}
        modifiedAt={r.article.modifiedAt}
      />
    </>
  );
}
