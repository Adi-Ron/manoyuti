import { NextRequest, NextResponse } from "next/server";
import { psychologistAccess } from "@/lib/staff-access";
import { isSameOrigin } from "@/lib/request-origin";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { hasCompleteProfile } from "@/lib/psychologist-profile";

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request))
    return NextResponse.json(
      { error: "Invalid request origin." },
      { status: 403 },
    );
  const access = await psychologistAccess(true);
  if (access.error) return access.error;
  if (access.staff.onboardingComplete)
    return NextResponse.json({ success: true });
  if (
    !access.staff.psychologist ||
    !hasCompleteProfile(access.staff.psychologist)
  )
    return NextResponse.json(
      { error: "Complete your profile and upload your picture first." },
      { status: 400 },
    );
  let changed = false;
  try {
    const raw = await request.text();
    if (raw.length > 1000)
      return NextResponse.json(
        { error: "Invalid setup request." },
        { status: 413 },
      );
    let body: { password?: unknown };
    try {
      body = JSON.parse(raw);
    } catch {
      return NextResponse.json(
        { error: "Invalid setup request." },
        { status: 400 },
      );
    }
    if (!body || typeof body !== "object" || Array.isArray(body))
      return NextResponse.json(
        { error: "Invalid setup request." },
        { status: 400 },
      );
    if (body.password !== undefined) {
      if (
        typeof body.password !== "string" ||
        body.password.length < 12 ||
        body.password.length > 128
      )
        return NextResponse.json(
          {
            error:
              "Use a password of 12–128 characters, or keep your current password.",
          },
          { status: 400 },
        );
      const { error } = await (
        await createClient()
      ).auth.updateUser({ password: body.password });
      if (error)
        return NextResponse.json(
          {
            error:
              "Your password could not be changed. Check the account requirements, or keep your current password for now.",
          },
          { status: 400 },
        );
      changed = true;
    }
    const { data, error } = await createServiceClient()
      .from("psychologists")
      .update({
        onboarding_completed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", access.staff.user.id)
      .eq("is_active", true)
      .is("onboarding_completed_at", null)
      .select("id")
      .maybeSingle();
    if (error || !data) throw new Error();
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json(
      {
        error: changed
          ? "Your password was updated, but setup could not finish. Choose “Keep current password” to try finishing again."
          : "Setup could not be completed. Your profile is saved; please try again.",
      },
      { status: 503 },
    );
  }
}
