import { NextRequest, NextResponse } from "next/server";
import { getJournalActor, JournalError } from "@/lib/journal-access";
import { createServiceClient } from "@/lib/supabase/service";
import { emptyJournalDraft } from "@/lib/journal-content";
import { PRIVATE_HEADERS } from "@/lib/client-privacy";
import { auditAccess, rateLimit } from "@/lib/privacy-audit";
import { isSameOrigin } from "@/lib/request-origin";
export async function GET() {
  const actor = await getJournalActor();
  if (!actor)
    return NextResponse.json(
      { error: "Editorial sign-in required." },
      { status: 403, headers: PRIVATE_HEADERS },
    );
  try {
    const db = createServiceClient();
    let q = db
      .from("journal_posts")
      .select(
        "id,draft,revision,published_revision,published_slug,status,updated_at,first_published_at",
      )
      .order("updated_at", { ascending: false })
      .limit(200);
    if (!actor.isAdmin) q = q.eq("owner_id", actor.user.id);
    const { data, error } = await q;
    if (error)
      throw new JournalError(
        "Articles could not be loaded. Check the publishing migration.",
        503,
      );
    await auditAccess(db, actor.user.id, "journal.list", null);
    return NextResponse.json(
      {
        posts: (data || []).map((p) => ({
          ...p,
          draft: { title: p.draft.title, category: p.draft.category },
        })),
      },
      { headers: PRIVATE_HEADERS },
    );
  } catch {
    return NextResponse.json(
      { error: "Articles could not be loaded." },
      { status: 503, headers: PRIVATE_HEADERS },
    );
  }
}
export async function POST(request: NextRequest) {
  if (!isSameOrigin(request))
    return NextResponse.json(
      { error: "Invalid request origin." },
      { status: 403 },
    );
  const actor = await getJournalActor();
  if (!actor)
    return NextResponse.json(
      { error: "Editorial sign-in required." },
      { status: 403 },
    );
  try {
    const db = createServiceClient();
    await rateLimit(db, "journal-create", actor.user.id, 20, 3600);
    const a = actor.membership;
    const draft = emptyJournalDraft(
      a
        ? {
            name: a.full_name,
            qualifications: a.qualifications,
            bio: a.bio,
            slug: a.public_slug,
            url: a.public_url,
            photoId: a.photo_asset_id || "",
          }
        : { name: actor.name },
    );
    const { data, error } = await db
      .from("journal_posts")
      .insert({ owner_id: actor.user.id, draft })
      .select("id")
      .single();
    if (error || !data) throw new Error();
    await auditAccess(db, actor.user.id, "journal.create", data.id);
    return NextResponse.json(
      { id: data.id },
      { status: 201, headers: PRIVATE_HEADERS },
    );
  } catch {
    return NextResponse.json(
      {
        error:
          "The draft could not be created. Check the publishing migration and try again.",
      },
      { status: 503, headers: PRIVATE_HEADERS },
    );
  }
}
