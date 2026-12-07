import type { Metadata } from "next";
import type { PublicJournalArticle } from "./journal-public";
import { siteOrigin, nodeText } from "./journal-content";
export function articleCanonical(article: PublicJournalArticle) {
  return article.draft.canonical || `${siteOrigin()}/blog/${article.slug}`;
}
export function articleMetadata(a: PublicJournalArticle): Metadata {
  const d = a.draft,
    url = articleCanonical(a),
    imageId = d.socialImageId || d.coverId;
  const images = imageId
    ? [
        {
          url: `${siteOrigin()}/api/journal/media/${imageId}`,
          alt: d.socialImageId ? d.socialAlt : d.coverAlt,
        },
      ]
    : [];
  return {
    title: d.seoTitle || d.title,
    description: d.seoDescription || d.excerpt,
    alternates: { canonical: url },
    authors: [
      {
        name: d.author.name,
        url: d.author.slug
          ? `${siteOrigin()}/blog/authors/${d.author.slug}`
          : d.author.url || undefined,
      },
    ],
    robots: { index: !d.noindex, follow: true },
    openGraph: {
      type: "article",
      title: d.socialTitle || d.seoTitle || d.title,
      description: d.socialDescription || d.seoDescription || d.excerpt,
      url,
      siteName: "Manoyuti",
      locale: d.language.replace("-", "_"),
      publishedTime: a.publishedAt,
      modifiedTime: a.modifiedAt,
      authors: [d.author.name],
      tags: d.tags,
      images,
    },
    twitter: {
      card: imageId ? "summary_large_image" : "summary",
      title: d.socialTitle || d.title,
      description: d.socialDescription || d.excerpt,
      images: images.map((i) => i.url),
    },
  };
}
export function articleStructuredData(a: PublicJournalArticle) {
  const d = a.draft,
    base = siteOrigin(),
    url = articleCanonical(a);
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BlogPosting",
        "@id": `${url}#article`,
        headline: d.title,
        description: d.seoDescription || d.excerpt,
        datePublished: a.publishedAt,
        dateModified: a.modifiedAt,
        inLanguage: d.language,
        articleSection: d.category,
        keywords: d.tags.join(", "),
        mainEntityOfPage: { "@type": "WebPage", "@id": url },
        author: {
          "@type": "Person",
          name: d.author.name,
          ...(d.author.slug
            ? { url: `${base}/blog/authors/${d.author.slug}` }
            : { ...(d.author.url ? { url: d.author.url } : {}) }),
          ...(d.author.qualifications
            ? { jobTitle: d.author.qualifications }
            : {}),
        },
        publisher: { "@type": "Organization", name: "Manoyuti", url: base },
        ...(d.coverId
          ? { image: [`${base}/api/journal/media/${d.coverId}`] }
          : {}),
        ...(d.city || d.region || d.country
          ? {
              spatialCoverage: {
                "@type": "Place",
                name: [d.city, d.region, d.country].filter(Boolean).join(", "),
              },
            }
          : {}),
        ...(d.references.length
          ? {
              citation: d.references.map((r) => ({
                "@type": "CreativeWork",
                name: r.title,
                url: r.url,
                ...(r.publisher
                  ? {
                      publisher: { "@type": "Organization", name: r.publisher },
                    }
                  : {}),
                ...(r.date ? { datePublished: r.date } : {}),
              })),
            }
          : {}),
        wordCount: nodeText(d.body).trim().split(/\s+/).filter(Boolean).length,
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: base },
          {
            "@type": "ListItem",
            position: 2,
            name: "Journal",
            item: `${base}/blog`,
          },
          { "@type": "ListItem", position: 3, name: d.title, item: url },
        ],
      },
    ],
  };
}
