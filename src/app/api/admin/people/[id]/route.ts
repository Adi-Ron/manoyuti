import { isSameOrigin } from "@/lib/request-origin";
import { NextRequest, NextResponse } from "next/server";
import { getAdminUser } from "@/lib/admin";
import { createServiceClient } from "@/lib/supabase/service";
import {
  PeopleError,
  PSYCHOLOGIST_COLUMNS,
  UUID,
  validatePsychologist,
} from "@/lib/psychologists";

export async function PATCH(
  request: NextRequest,
  { params: paramsPromise }: { params: Promise<{ id: string }> },
) {
  const params = await paramsPromise;
  if (!isSameOrigin(request))
    return NextResponse.json(
      { error: "Invalid request origin." },
      { status: 403 },
    );
  if (!(await getAdminUser()))
    return NextResponse.json(
      { error: "Administrator access is required." },
      { status: 403 },
    );
  if (!UUID.test(params.id))
    return NextResponse.json(
      { error: "Invalid psychologist." },
      { status: 400 },
    );
  try {
    const text = await request.text();
    if (text.length > 4000)
      return NextResponse.json(
        { error: "Please keep the account details brief." },
        { status: 413 },
      );
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      return NextResponse.json(
        { error: "Invalid account details." },
        { status: 400 },
      );
    }
    const { full_name, bio, is_active } = validatePsychologist(body, false);
    const { data, error } = await createServiceClient()
      .from("psychologists")
      .update({ full_name, bio, is_active })
      .eq("id", params.id)
      .select(PSYCHOLOGIST_COLUMNS)
      .maybeSingle();
    if (error) throw error;
    if (!data)
      return NextResponse.json(
        { error: "This psychologist was not found." },
        { status: 404 },
      );
    return NextResponse.json({ person: data });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof PeopleError
            ? error.message
            : "Could not update this psychologist. Please try again.",
      },
      { status: error instanceof PeopleError ? error.status : 503 },
    );
  }
}
