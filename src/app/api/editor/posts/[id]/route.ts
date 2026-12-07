import { readJournalJson } from "@/lib/journal-request";
import { NextRequest, NextResponse } from "next/server";
import {
  getJournalActor,
  ownedJournalPost,
  JournalError,
} from "@/lib/journal-access";
import { createServiceClient } from "@/lib/supabase/service";
import { mutateJournalPost } from "@/lib/journal-service";
import { JOURNAL_UUID, JournalValidationError } from "@/lib/journal-content";
import { PRIVATE_HEADERS } from "@/lib/client-privacy";
import { auditAccess, rateLimit } from "@/lib/privacy-audit";
import { isSameOrigin } from "@/lib/request-origin";
export async function GET(
  _r: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const actor = await getJournalActor();
  if (!actor || !JOURNAL_UUID.test(id))
    return NextResponse.json(
      { error: "Article unavailable." },
      { status: 404, headers: PRIVATE_HEADERS },
    );
  try {
    const db = createServiceClient();
    const post = await ownedJournalPost(db, actor, id);
    await auditAccess(db, actor.user.id, "journal.draft.read", id);
    const v = await db
      .from("journal_versions")
      .select("id,revision,action,created_at")
      .eq("post_id", id)
      .order("revision", { ascending: false })
      .limit(40);
    if (v.error) throw new Error();
    return NextResponse.json(
      { post, versions: v.data },
      { headers: PRIVATE_HEADERS },
    );
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof JournalError ? e.message : "Article unavailable." },
      {
        status: e instanceof JournalError ? e.status : 503,
        headers: PRIVATE_HEADERS,
      },
    );
  }
}
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!isSameOrigin(request))
    return NextResponse.json(
      { error: "Invalid request origin." },
      { status: 403 },
    );
  const actor = await getJournalActor();
  if (!actor || !JOURNAL_UUID.test(id))
    return NextResponse.json(
      { error: "Article unavailable." },
      { status: 404 },
    );
  try {
    const input = await readJournalJson(request, 280000);
    const db = createServiceClient();
    await rateLimit(db, "journal-save", actor.user.id, 150, 600);
    const post = await mutateJournalPost(db, actor, id, input);
    return NextResponse.json({ post }, { headers: PRIVATE_HEADERS });
  } catch (e) {
    return NextResponse.json(
      {
        error:
          e instanceof JournalError || e instanceof JournalValidationError
            ? e.message
            : "The article could not be saved.",
      },
      {
        status:
          e instanceof JournalError
            ? e.status
            : e instanceof JournalValidationError
              ? 400
              : 503,
        headers: PRIVATE_HEADERS,
      },
    );
  }
}
