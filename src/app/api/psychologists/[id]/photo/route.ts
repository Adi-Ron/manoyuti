import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { UUID } from "@/lib/psychologists";
import { ownPhotoPath, PHOTO_BUCKET } from "@/lib/profile-photo";

export const dynamic = "force-dynamic";
export async function GET(
  _request: Request,
  { params: paramsPromise }: { params: Promise<{ id: string }> },
) {
  const params = await paramsPromise;
  if (!UUID.test(params.id)) return new NextResponse(null, { status: 404 });
  const db = createServiceClient();
  const { data: person, error } = await db
    .from("psychologists")
    .select("photo_path")
    .eq("id", params.id)
    .eq("is_active", true)
    .not("onboarding_completed_at", "is", null)
    .maybeSingle();
  if (error || !person || !ownPhotoPath(params.id, person.photo_path))
    return new NextResponse(null, { status: 404 });
  const { data, error: photoError } = await db.storage
    .from(PHOTO_BUCKET)
    .download(person.photo_path);
  if (photoError || !data) return new NextResponse(null, { status: 404 });
  return new NextResponse(data, {
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
