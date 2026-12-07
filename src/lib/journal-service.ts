import type { SupabaseClient } from "@supabase/supabase-js";
import {
  type JournalActor,
  JournalError,
  ownedJournalPost,
} from "./journal-access";
import {
  validateJournalDraft,
  publicationIssues,
  journalAssetIds,
  JOURNAL_UUID,
  type JournalDraft,
} from "./journal-content";
import { auditAccess } from "./privacy-audit";
export async function checkJournalAssets(
  db: SupabaseClient,
  actor: JournalActor,
  ownerId: string,
  draft: JournalDraft,
) {
  const ids = journalAssetIds(draft);
  if (!ids.length) return ids;
  let query = db.from("journal_assets").select("id").in("id", ids);
  if (!actor.isAdmin) query = query.eq("owner_id", ownerId);
  const { data, error } = await query;
  if (error || data?.length !== ids.length)
    throw new JournalError(
      "An image is unavailable. Use images uploaded to this author’s workspace.",
    );
  return ids;
}
export async function mutateJournalPost(
  db: SupabaseClient,
  actor: JournalActor,
  id: string,
  input: unknown,
) {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new JournalError("Invalid article request.");
  const b = input as Record<string, unknown>,
    post = await ownedJournalPost(db, actor, id);
  if (
    typeof b.revision !== "number" ||
    !Number.isInteger(b.revision) ||
    b.revision !== post.revision
  )
    throw new JournalError(
      "This article changed in another session. Refresh before saving.",
      409,
    );
  if (
    !["save", "publish", "unpublish", "archive", "restore"].includes(
      String(b.action),
    )
  )
    throw new JournalError("Choose a valid editorial action.");
  let draft: JournalDraft | null = null;
  if (b.action === "save") draft = validateJournalDraft(b.draft);
  if (b.action === "publish") {
    draft = validateJournalDraft(post.draft);
    const issues = publicationIssues(draft);
    if (issues.length) throw new JournalError(issues.join(" "));
    // Authorship for new editor-owned posts comes from the trusted profile, not an editable role/owner field.
    const legacy = await db
      .from("journal_legacy_routes")
      .select("slug")
      .eq("post_id", id)
      .maybeSingle();
    if (legacy.error)
      throw new JournalError(
        "Publishing could not verify the original article.",
        503,
      );
    if (draft.related.length) {
      const [live, original] = await Promise.all([
        db
          .from("journal_posts")
          .select("published_slug")
          .eq("status", "published")
          .in("published_slug", draft.related)
          .neq("id", id),
        db
          .from("journal_legacy_routes")
          .select("slug")
          .eq("managed", false)
          .in("slug", draft.related),
      ]);
      if (live.error || original.error)
        throw new JournalError("Related articles could not be checked.", 503);
      const available = new Set([
        ...(live.data || []).map((x) => x.published_slug),
        ...(original.data || []).map((x) => x.slug),
      ]);
      if (
        draft.related.includes(draft.slug) ||
        draft.related.some((s) => !available.has(s))
      )
        throw new JournalError(
          "Choose existing, published related articles other than this article.",
        );
    }
    if (!legacy.data && !actor.isAdmin) {
      const a = actor.membership!;
      if (
        draft.author.name !== a.full_name ||
        draft.author.slug !== a.public_slug ||
        draft.author.qualifications !== a.qualifications ||
        draft.author.bio !== a.bio ||
        draft.author.url !== a.public_url ||
        draft.author.photoId !== (a.photo_asset_id || "")
      )
        throw new JournalError(
          "Your author profile changed. Refresh the author credit and save before publishing.",
        );
    }
  }
  if (b.action === "restore") {
    if (typeof b.versionId !== "string" || !JOURNAL_UUID.test(b.versionId))
      throw new JournalError("Choose a saved version.");
    const v = await db
      .from("journal_versions")
      .select("payload")
      .eq("id", b.versionId)
      .eq("post_id", id)
      .maybeSingle();
    if (v.error || !v.data) throw new JournalError("Version unavailable.", 404);
    draft = validateJournalDraft(v.data.payload);
  }
  const assets = draft
    ? await checkJournalAssets(db, actor, post.owner_id, draft)
    : [];
  await auditAccess(db, actor.user.id, `journal.${b.action}`, id);
  const { data, error } = await db.rpc("journal_mutate", {
    p_post: id,
    p_actor: actor.user.id,
    p_expected: b.revision,
    p_action: b.action,
    p_payload: draft,
    p_assets: assets,
  });
  if (error)
    throw new JournalError(
      error.code === "23505"
        ? "This article address is already in use. Choose another."
        : error.code === "40001"
          ? "The draft changed in another session. Refresh before trying again."
          : "This article could not be updated. Its last published version is unchanged.",
      error.code === "40001" || error.code === "23505" ? 409 : 503,
    );
  return data;
}
