import { readJournalJson } from "@/lib/journal-request";
import { NextRequest, NextResponse } from "next/server";
import { getJournalActor, EDITOR_COLUMNS } from "@/lib/journal-access";
import { createServiceClient } from "@/lib/supabase/service";
import { safeWebUrl, JOURNAL_UUID } from "@/lib/journal-content";
import { PRIVATE_HEADERS } from "@/lib/client-privacy";
import { auditAccess } from "@/lib/privacy-audit";
import { isSameOrigin } from "@/lib/request-origin";
export async function GET() {
  const a = await getJournalActor();
  if (!a)
    return NextResponse.json(
      { error: "Editorial sign-in required." },
      { status: 403 },
    );
  return NextResponse.json(
    { profile: a.membership, isAdmin: a.isAdmin },
    { headers: PRIVATE_HEADERS },
  );
}
export async function PUT(request: NextRequest) {
  if (!isSameOrigin(request))
    return NextResponse.json(
      { error: "Invalid request origin." },
      { status: 403 },
    );
  const a = await getJournalActor();
  if (!a?.membership)
    return NextResponse.json(
      {
        error:
          "An editor profile is required. Administrators can manage article author credits directly.",
      },
      { status: 403 },
    );
  try {
    const b = await readJournalJson(request, 5000);
    const limits: Record<string, number> = {
      full_name: 120,
      bio: 1000,
      qualifications: 200,
      public_url: 2000,
    };
    const patch: Record<string, string | null> = {};
    for (const [k, max] of Object.entries(limits)) {
      if (typeof b[k] !== "string" || b[k].length > max) throw new Error();
      patch[k] = b[k].trim();
    }
    if (!patch.full_name || (patch.public_url && !safeWebUrl(patch.public_url)))
      throw new Error();
    const photo = typeof b.photo_asset_id === "string" ? b.photo_asset_id : "";
    if (photo && !JOURNAL_UUID.test(photo)) throw new Error();
    const db = createServiceClient();
    if (photo) {
      const { data } = await db
        .from("journal_assets")
        .select("id")
        .eq("id", photo)
        .eq("owner_id", a.user.id)
        .maybeSingle();
      if (!data) throw new Error();
    }
    patch.photo_asset_id = photo || null;
    await auditAccess(db, a.user.id, "journal.author.update", a.user.id);
    const { data, error } = await db
      .from("blog_editors")
      .update(patch)
      .eq("id", a.user.id)
      .eq("is_active", true)
      .select(EDITOR_COLUMNS)
      .single();
    if (error) throw new Error();
    return NextResponse.json({ profile: data }, { headers: PRIVATE_HEADERS });
  } catch {
    return NextResponse.json(
      { error: "Check your public author details and try again." },
      { status: 400, headers: PRIVATE_HEADERS },
    );
  }
}
