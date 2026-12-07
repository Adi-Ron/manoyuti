import { readJournalJson } from "@/lib/journal-request";
import { NextRequest, NextResponse } from "next/server";
import { getJournalActor } from "@/lib/journal-access";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { auditAccess, rateLimit } from "@/lib/privacy-audit";
import { PRIVATE_HEADERS } from "@/lib/client-privacy";
import { isSameOrigin } from "@/lib/request-origin";
export async function PUT(request: NextRequest) {
  if (!isSameOrigin(request))
    return NextResponse.json(
      { error: "Invalid request origin." },
      { status: 403 },
    );
  const a = await getJournalActor();
  if (!a)
    return NextResponse.json(
      { error: "Editorial sign-in required." },
      { status: 403 },
    );
  try {
    const b = await readJournalJson(request, 1000);
    if (
      typeof b.password !== "string" ||
      b.password.length < 12 ||
      b.password.length > 128
    )
      throw new Error();
    const db = createServiceClient();
    await rateLimit(db, "editor-password", a.user.id, 5, 900);
    const { error } = await (
      await createClient()
    ).auth.updateUser({ password: b.password });
    if (error) throw new Error();
    await auditAccess(db, a.user.id, "journal.password.update", null);
    return NextResponse.json({ success: true }, { headers: PRIVATE_HEADERS });
  } catch {
    return NextResponse.json(
      {
        error:
          "Use a password of 12–128 characters. The password could not be updated.",
      },
      { status: 400, headers: PRIVATE_HEADERS },
    );
  }
}
