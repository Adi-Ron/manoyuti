import { cache } from "react";
import { createServiceClient } from "./supabase/service";
import { validateJournalDraft, type JournalDraft } from "./journal-content";
export type PublicJournalArticle = {
  id: string;
  slug: string;
  publishedAt: string;
  modifiedAt: string;
  draft: JournalDraft;
};
export const journalEnabled = () =>
  process.env.BLOG_PUBLISHING_ENABLED === "true";
export const publicJournalArticles = cache(
  async (): Promise<PublicJournalArticle[]> => {
    if (!journalEnabled()) return [];
    const db = createServiceClient(),
      result: PublicJournalArticle[] = [];
    // Read bounded pages so older URLs do not disappear at PostgREST's default row limit.
    for (let offset = 0; ; offset += 100) {
      const posts = await db
        .from("journal_posts")
        .select(
          "id,published_slug,published_version_id,first_published_at,published_modified_at",
        )
        .eq("status", "published")
        .not("published_version_id", "is", null)
        .order("first_published_at", { ascending: false })
        .order("id")
        .range(offset, offset + 99);
      if (posts.error)
        throw new Error("The journal is temporarily unavailable.");
      if (!posts.data?.length) break;
      const versions = await db
        .from("journal_versions")
        .select("id,payload")
        .in(
          "id",
          posts.data.map((p) => p.published_version_id),
        );
      if (versions.error)
        throw new Error("The journal is temporarily unavailable.");
      const map = new Map((versions.data || []).map((v) => [v.id, v.payload]));
      result.push(
        ...posts.data.map((p) => {
          const payload = map.get(p.published_version_id);
          if (!payload) throw new Error("A published article is unavailable.");
          return {
            id: p.id,
            slug: p.published_slug,
            publishedAt: p.first_published_at,
            modifiedAt: p.published_modified_at,
            draft: validateJournalDraft(payload),
          };
        }),
      );
      if (posts.data.length < 100) break;
    }
    return result;
  },
);
export const legacyJournalStates = cache(async () => {
  if (!journalEnabled())
    return new Map<string, { managed: boolean; post_id: string | null }>();
  const { data, error } = await createServiceClient()
    .from("journal_legacy_routes")
    .select("slug,managed,post_id");
  if (error) throw new Error("The journal is temporarily unavailable.");
  return new Map(
    (data || []).map((r) => [
      r.slug,
      { managed: r.managed, post_id: r.post_id },
    ]),
  );
});
export async function resolveJournalSlug(
  slug: string,
): Promise<
  | { kind: "article"; article: PublicJournalArticle }
  | { kind: "redirect"; slug: string }
  | { kind: "legacy" }
  | { kind: "missing" }
> {
  if (!journalEnabled()) return { kind: "legacy" };
  const [articles, legacy] = await Promise.all([
    publicJournalArticles(),
    legacyJournalStates(),
  ]);
  const direct = articles.find((a) => a.slug === slug);
  if (direct) return { kind: "article", article: direct };
  const old = legacy.get(slug);
  if (old && !old.managed) return { kind: "legacy" };
  const { data, error } = await createServiceClient()
    .from("journal_slug_aliases")
    .select("post_id")
    .eq("slug", slug)
    .maybeSingle();
  if (error) throw new Error("The journal is temporarily unavailable.");
  const target = data && articles.find((a) => a.id === data.post_id);
  return target ? { kind: "redirect", slug: target.slug } : { kind: "missing" };
}
