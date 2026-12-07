import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { getJournalActor } from "@/lib/journal-access";
import { ownedJournalPage } from "@/lib/journal-page";
import { createServiceClient } from "@/lib/supabase/service";
import { validateJournalDraft, JOURNAL_UUID } from "@/lib/journal-content";
import { ArticleView } from "@/components/journal/ArticleView";
import { auditAccess } from "@/lib/privacy-audit";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Private article preview",
  robots: { index: false, follow: false },
};
export default async function Preview({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ version?: string }>;
}) {
  const { id } = await params,
    { version } = await searchParams;
  const a = await getJournalActor();
  if (!a) redirect("/editor/login");
  if (!JOURNAL_UUID.test(id)) notFound();
  const db = createServiceClient(),
    post = await ownedJournalPage(db, a, id);
  let payload = post.draft,
    label = "Current draft";
  if (version) {
    if (!JOURNAL_UUID.test(version)) notFound();
    const v = await db
      .from("journal_versions")
      .select("payload,revision")
      .eq("id", version)
      .eq("post_id", id)
      .maybeSingle();
    if (v.error) throw new Error("Version preview unavailable.");
    if (!v.data) notFound();
    payload = v.data.payload;
    label = `Saved version ${v.data.revision}`;
  }
  await auditAccess(db, a.user.id, "journal.preview", id);
  return (
    <>
      <div className="editor-preview-banner">
        <strong>Private preview · {label}</strong>
        <span>Only you and authorized administrators can open this page.</span>
        <Link href={`/editor/articles/${id}`}>← Back to editing</Link>
      </div>
      <ArticleView draft={validateJournalDraft(payload)} preview />
    </>
  );
}
