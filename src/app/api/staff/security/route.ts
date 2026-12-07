import { NextRequest, NextResponse } from "next/server";
import { getStaffIdentity } from "@/lib/staff";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { isSameOrigin } from "@/lib/request-origin";
import { activateStaffSession } from "@/lib/staff-security";
import { PRIVATE_HEADERS } from "@/lib/client-privacy";
import { auditAccess, rateLimit } from "@/lib/privacy-audit";

export async function GET() {
  const staff = await getStaffIdentity();
  if (!staff)
    return NextResponse.json(
      { error: "Sign in first." },
      { status: 401, headers: PRIVATE_HEADERS },
    );
  const { data, error } = await (await createClient()).auth.mfa.listFactors();
  if (error)
    return NextResponse.json(
      { error: "Security settings could not be loaded." },
      { status: 503, headers: PRIVATE_HEADERS },
    );
  return NextResponse.json(
    {
      factors: data.totp
        .filter((f) => f.status === "verified")
        .map((f) => ({ id: f.id })),
    },
    { headers: PRIVATE_HEADERS },
  );
}
export async function POST(request: NextRequest) {
  if (!isSameOrigin(request))
    return NextResponse.json(
      { error: "Invalid request origin." },
      { status: 403 },
    );
  const staff = await getStaffIdentity();
  if (!staff)
    return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  try {
    const raw = await request.text();
    if (raw.length > 1000) throw new Error("Invalid verification request.");
    const body = JSON.parse(raw),
      auth = (await createClient()).auth;
    const db = createServiceClient();
    await rateLimit(db, "staff-mfa", staff.user.id, 10, 600);
    if (body.action === "enroll") {
      const { data: factors, error: listError } = await auth.mfa.listFactors();
      if (listError || factors.totp.some((f) => f.status === "verified"))
        throw new Error("Use your existing authenticator to verify access.");
      // Supabase limits outstanding factors. Only remove unfinished factors belonging to this caller.
      for (const factor of factors.all.filter(
        (f) => f.factor_type === "totp" && f.status === "unverified",
      ))
        await auth.mfa.unenroll({ factorId: factor.id });
      const { data, error } = await auth.mfa.enroll({
        factorType: "totp",
        friendlyName: "Manoyuti authenticator",
        issuer: "Manoyuti",
      });
      if (error)
        throw new Error(
          "Authenticator setup could not be started. Please try again.",
        );
      return NextResponse.json(
        { id: data.id, qr: data.totp.qr_code, secret: data.totp.secret },
        { headers: PRIVATE_HEADERS },
      );
    }
    if (
      body.action !== "verify" ||
      !/^\d{6}$/.test(body.code) ||
      typeof body.factorId !== "string"
    )
      throw new Error("Enter the six-digit code from your authenticator.");
    const { error } = await auth.mfa.challengeAndVerify({
      factorId: body.factorId,
      code: body.code,
    });
    if (error) {
      await auditAccess(db, staff.user.id, "staff.mfa", null, "denied");
      throw new Error(
        "That code did not match. Try the current authenticator code.",
      );
    }
    await auditAccess(db, staff.user.id, "staff.mfa", null);
    await activateStaffSession(staff.user.id);
    return NextResponse.json(
      {
        success: true,
        destination:
          staff.role === "editor"
            ? "/editor"
            : staff.onboardingComplete
              ? "/admin"
              : "/admin/onboarding",
      },
      { headers: PRIVATE_HEADERS },
    );
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Verification failed.",
      },
      { status: 400, headers: PRIVATE_HEADERS },
    );
  }
}
