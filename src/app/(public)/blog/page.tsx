import {
  JournalIndex,
  type JournalCard,
} from "@/components/journal/JournalIndex";
import { LEGACY_JOURNAL } from "@/lib/journal-legacy";
import {
  publicJournalArticles,
  legacyJournalStates,
} from "@/lib/journal-public";
import { readingMinutes, siteOrigin } from "@/lib/journal-content";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Journal",
  description:
    "Thoughtful reads on mental health, relationships and everyday wellbeing from Manoyuti.",
  alternates: { canonical: `${siteOrigin()}/blog` },
};
export default async function BlogPage() {
  const [articles, legacy] = await Promise.all([
    publicJournalArticles(),
    legacyJournalStates(),
  ]);
  const posts: JournalCard[] = [
    ...articles.map((a) => ({
      slug: a.slug,
      title: a.draft.title,
      desc: a.draft.excerpt,
      category: a.draft.category,
      readTime: `${readingMinutes(a.draft)} min read`,
      published: new Date(a.publishedAt).toLocaleDateString("en-IN", {
        month: "short",
        year: "numeric",
        timeZone: "Asia/Kolkata",
      }),
      coverId: a.draft.coverId,
      coverAlt: a.draft.coverAlt,
      author: a.draft.author.name,
    })),
    ...LEGACY_JOURNAL.filter((p) => !legacy.get(p.slug)?.managed),
  ];
  return <JournalIndex posts={posts} />;
}
