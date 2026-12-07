import { readJournalJson } from "@/lib/journal-request";
import { NextRequest, NextResponse } from "next/server";
import { getAdminUser } from "@/lib/admin";
import { createServiceClient } from "@/lib/supabase/service";
import { JOURNAL_UUID } from "@/lib/journal-content";
import { PRIVATE_HEADERS } from "@/lib/client-privacy";
import { auditAccess } from "@/lib/privacy-audit";
import { isSameOrigin } from "@/lib/request-origin";
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!isSameOrigin(request))
    return NextResponse.json(
      { error: "Invalid request origin." },
      { status: 403 },
    );
  const admin = await getAdminUser();
  if (!admin)
    return NextResponse.json(
      { error: "Administrator access required." },
      { status: 403 },
    );
  try {
    const { id } = await params;
    if (!JOURNAL_UUID.test(id)) throw new Error();
    const b = await readJournalJson(request, 300);
    if (typeof b.is_active !== "boolean") throw new Error();
    const db = createServiceClient();
    await auditAccess(db, admin.user.id, "journal.editor.status", id);
    const { data, error } = await db
      .from("blog_editors")
      .update({ is_active: b.is_active })
      .eq("id", id)
      .select("id,is_active")
      .maybeSingle();
    if (error || !data) throw new Error();
    return NextResponse.json({ editor: data }, { headers: PRIVATE_HEADERS });
  } catch {
    return NextResponse.json(
      { error: "Editor access could not be updated." },
      { status: 400, headers: PRIVATE_HEADERS },
    );
  }
}
