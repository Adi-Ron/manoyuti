import { NextRequest, NextResponse } from "next/server";
import { getJournalActor } from "@/lib/journal-access";
import { createServiceClient } from "@/lib/supabase/service";
import { JOURNAL_UUID } from "@/lib/journal-content";
import { PRIVATE_HEADERS } from "@/lib/client-privacy";
export const dynamic = "force-dynamic";
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!JOURNAL_UUID.test(id))
    return new NextResponse(null, { status: 404, headers: PRIVATE_HEADERS });
  try {
    const db = createServiceClient();
    const { data: asset, error } = await db
      .from("journal_assets")
      .select("id,owner_id,storage_path")
      .eq("id", id)
      .maybeSingle();
    if (error || !asset)
      return new NextResponse(null, { status: 404, headers: PRIVATE_HEADERS });
    let allowed = false;
    const preview = request.nextUrl.searchParams.get("preview") === "1";
    if (preview) {
      const actor = await getJournalActor();
      allowed = !!actor && (actor.isAdmin || actor.user.id === asset.owner_id);
    } else if (process.env.BLOG_PUBLISHING_ENABLED === "true") {
      const check = await db.rpc("journal_asset_is_public", { p_asset: id });
      if (check.error) throw new Error();
      allowed = check.data === true;
    }
    if (!allowed)
      return new NextResponse(null, { status: 404, headers: PRIVATE_HEADERS });
    const file = await db.storage
      .from("journal-media")
      .download(asset.storage_path);
    if (file.error || !file.data) throw new Error();
    return new NextResponse(await file.data.arrayBuffer(), {
      headers: {
        ...(preview
          ? PRIVATE_HEADERS
          : { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" }),
        "Content-Type": "image/webp",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new NextResponse(null, { status: 404, headers: PRIVATE_HEADERS });
  }
}
