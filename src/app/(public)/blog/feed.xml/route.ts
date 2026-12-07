import { LEGACY_JOURNAL } from "@/lib/journal-legacy";
import {
  publicJournalArticles,
  legacyJournalStates,
} from "@/lib/journal-public";
import { siteOrigin } from "@/lib/journal-content";
import { articleCanonical } from "@/lib/journal-seo";
export const dynamic = "force-dynamic";
const xml = (s: string) =>
  s.replace(
    /[<>&"']/g,
    (c) =>
      ({
        "<": "&lt;",
        ">": "&gt;",
        "&": "&amp;",
        '"': "&quot;",
        "'": "&apos;",
      })[c]!,
  );
export async function GET() {
  try {
    const base = siteOrigin();
    const articles = (await publicJournalArticles()).filter(
      (a) =>
        !a.draft.noindex && articleCanonical(a) === `${base}/blog/${a.slug}`,
    );
    const legacy = await legacyJournalStates();
    const originals = LEGACY_JOURNAL.filter(
      (p) => !legacy.get(p.slug)?.managed,
    );
    return new Response(
      `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>Manoyuti journal</title><link>${xml(base)}/blog</link><description>Thoughtful reads on psychology and wellbeing.</description>${originals.map((a) => `<item><title>${xml(a.title)}</title><link>${xml(base)}/blog/${xml(a.slug)}</link><guid isPermaLink="true">${xml(base)}/blog/${xml(a.slug)}</guid><description>${xml(a.desc)}</description></item>`).join("")}${articles.map((a) => `<item><title>${xml(a.draft.title)}</title><link>${xml(base)}/blog/${xml(a.slug)}</link><guid isPermaLink="true">${xml(base)}/blog/${xml(a.slug)}</guid><description>${xml(a.draft.excerpt)}</description><pubDate>${new Date(a.publishedAt).toUTCString()}</pubDate></item>`).join("")}</channel></rss>`,
      {
        headers: {
          "Content-Type": "application/rss+xml; charset=utf-8",
          "Cache-Control": "no-store",
        },
      },
    );
  } catch {
    return new Response("Feed temporarily unavailable.", { status: 503 });
  }
}
