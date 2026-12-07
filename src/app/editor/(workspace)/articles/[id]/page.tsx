import { notFound, redirect } from "next/navigation";
import { getJournalActor } from "@/lib/journal-access";
import { ownedJournalPage } from "@/lib/journal-page";
import { createServiceClient } from "@/lib/supabase/service";
import { JOURNAL_UUID } from "@/lib/journal-content";
import { WritingEditor } from "./WritingEditor";
import { auditAccess } from "@/lib/privacy-audit";
export const dynamic = "force-dynamic";
export default async function WritingPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const actor = await getJournalActor();
  if (!actor) redirect("/editor/login");
  if (!JOURNAL_UUID.test(id)) notFound();
  const db = createServiceClient();
  const post = await ownedJournalPage(db, actor, id);
  const versions = await db
    .from("journal_versions")
    .select("id,revision,action,created_at")
    .eq("post_id", id)
    .order("revision", { ascending: false })
    .limit(40);
  if (versions.error) throw new Error("Article history unavailable.");
  await auditAccess(db, actor.user.id, "journal.read", id);
  return (
    <WritingEditor
      publishingEnabled={process.env.BLOG_PUBLISHING_ENABLED === "true"}
      initial={post}
      initialVersions={versions.data || []}
      author={
        actor.membership
          ? {
              name: actor.membership.full_name,
              qualifications: actor.membership.qualifications,
              bio: actor.membership.bio,
              slug: actor.membership.public_slug,
              url: actor.membership.public_url,
              photoId: actor.membership.photo_asset_id || "",
            }
          : null
      }
    />
  );
}
