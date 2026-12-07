import { NextResponse } from "next/server";
import { getStaffIdentity } from "@/lib/staff";
import { staffSessionValid } from "@/lib/staff-security";

export const dynamic = "force-dynamic";
export async function GET() {
  const staff = await getStaffIdentity();
  if (!staff)
    return NextResponse.json(
      {
        error:
          "This account does not have an active practice workspace. Please contact the administrator.",
      },
      { status: 403 },
    );
  const verified = await staffSessionValid(staff.user.id);
  return NextResponse.json(
    {
      role: staff.role,
      destination:
        staff.role === "editor"
          ? "/editor"
          : staff.onboardingComplete
            ? "/admin"
            : "/admin/onboarding",
      onboardingComplete: staff.onboardingComplete,
      mfaRequired: !verified,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
