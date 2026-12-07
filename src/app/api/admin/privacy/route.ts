import { NextRequest, NextResponse } from "next/server";
import { getAdminUser } from "@/lib/admin";
import { createServiceClient } from "@/lib/supabase/service";
import { auditAccess } from "@/lib/privacy-audit";
import { PRIVATE_HEADERS, UUID_PATTERN } from "@/lib/client-privacy";
import { isSameOrigin } from "@/lib/request-origin";
export async function PATCH(request: NextRequest) {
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
    const raw = await request.text();
    if (raw.length > 500) throw new Error();
    const { id, status } = JSON.parse(raw);
    if (
      !UUID_PATTERN.test(id) ||
      !["requested", "reviewing", "retention_hold", "fulfilled"].includes(
        status,
      )
    )
      throw new Error();
    const db = createServiceClient();
    await auditAccess(db, admin.user.id, "privacy.request.review", id);
    const { error } = await db
      .from("privacy_requests")
      .update({
        status,
        reviewed_at: new Date().toISOString(),
        reviewed_by: admin.user.id,
      })
      .eq("id", id);
    if (error) throw new Error();
    return NextResponse.json({ success: true }, { headers: PRIVATE_HEADERS });
  } catch {
    return NextResponse.json(
      { error: "The review status could not be saved." },
      { status: 400, headers: PRIVATE_HEADERS },
    );
  }
}
