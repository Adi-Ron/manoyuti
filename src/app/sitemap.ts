import type { MetadataRoute } from "next";
import {
  publicJournalArticles,
  legacyJournalStates,
} from "@/lib/journal-public";
import { LEGACY_JOURNAL } from "@/lib/journal-legacy";
import { siteOrigin } from "@/lib/journal-content";
import { articleCanonical } from "@/lib/journal-seo";
export const dynamic = "force-dynamic";
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteOrigin(),
    [articles, legacy] = await Promise.all([
      publicJournalArticles(),
      legacyJournalStates(),
    ]);
  const live = articles.filter(
    (a) => !a.draft.noindex && articleCanonical(a) === `${base}/blog/${a.slug}`,
  );
  const staticPages = [
    "",
    "/about",
    "/therapy",
    "/research",
    "/organisations",
    "/blog",
    "/contact",
    "/wellbeing-check",
    "/policies",
    "/terms-conditions",
  ];
  return [
    ...staticPages.map((path) => ({ url: `${base}${path}` })),
    ...live.map((a) => ({
      url: `${base}/blog/${a.slug}`,
      lastModified: a.modifiedAt,
    })),
    ...LEGACY_JOURNAL.filter((p) => !legacy.get(p.slug)?.managed).map((p) => ({
      url: `${base}/blog/${p.slug}`,
    })),
    ...Array.from(
      new Set(live.map((a) => a.draft.author.slug).filter(Boolean)),
    ).map((slug) => ({ url: `${base}/blog/authors/${slug}` })),
  ];
}
