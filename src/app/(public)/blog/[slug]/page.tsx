import { notFound, permanentRedirect } from "next/navigation";
import { resolveJournalSlug } from "@/lib/journal-public";
import { articleMetadata, articleStructuredData } from "@/lib/journal-seo";
import { escapeJsonLd } from "@/lib/journal-content";
import { ArticleView } from "@/components/journal/ArticleView";
export const dynamic = "force-dynamic";
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const r = await resolveJournalSlug(slug);
  return r.kind === "article"
    ? articleMetadata(r.article)
    : { robots: { index: false, follow: false } };
}
export default async function ArticlePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const r = await resolveJournalSlug(slug);
  if (r.kind === "redirect") permanentRedirect(`/blog/${r.slug}`);
  if (r.kind !== "article") notFound();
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
