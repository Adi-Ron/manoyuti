import { NextRequest, NextResponse } from "next/server";
import { getStaffUser } from "@/lib/staff";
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
  const staff = await getStaffUser();
  if (!staff)
    return NextResponse.json(
      { error: "Verify your staff account first." },
      { status: 401 },
    );
  try {
    const raw = await request.text();
    if (raw.length > 1000) throw new Error();
    const { password } = JSON.parse(raw);
    if (
      typeof password !== "string" ||
      password.length < 12 ||
      password.length > 128
    )
      throw new Error();
    const db = createServiceClient();
    await rateLimit(db, "password-change", staff.user.id, 5, 900);
    const { error } = await (
      await createClient()
    ).auth.updateUser({ password });
    if (error) throw new Error();
    await auditAccess(db, staff.user.id, "staff.password.update", null);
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
