import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { NextRequest, NextResponse } from "next/server";
import { getJournalActor } from "@/lib/journal-access";
import { createServiceClient } from "@/lib/supabase/service";
import { PRIVATE_HEADERS } from "@/lib/client-privacy";
import { rateLimit } from "@/lib/privacy-audit";
import { isSameOrigin } from "@/lib/request-origin";
export async function POST(request: NextRequest) {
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
    const db = createServiceClient();
    await rateLimit(db, "journal-upload", a.user.id, 30, 3600);
    const reader = request.body?.getReader();
    if (!reader) throw new Error();
    let total = 0;
    const chunks: Uint8Array[] = [];
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > 4500000) {
        await reader.cancel();
        throw new Error();
      }
      chunks.push(value);
    }
    const form = await new Response(Buffer.concat(chunks), {
      headers: { "Content-Type": request.headers.get("content-type") || "" },
    }).formData();
    const file = form.get("file");
    if (!(file instanceof File) || !file.size || file.size > 4000000)
      throw new Error();
    const image = sharp(Buffer.from(await file.arrayBuffer()), {
      limitInputPixels: 16000000,
      animated: false,
    });
    const metadata = await image.metadata();
    if (!["jpeg", "png", "webp"].includes(metadata.format || ""))
      throw new Error();
    const result = await image
      .rotate()
      .resize(2000, 2000, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 85 })
      .toBuffer({ resolveWithObject: true });
    const id = randomUUID(),
      path = `${a.user.id}/${id}.webp`;
    const uploaded = await db.storage
      .from("journal-media")
      .upload(path, result.data, { contentType: "image/webp", upsert: false });
    if (uploaded.error) throw new Error();
    const saved = await db
      .from("journal_assets")
      .insert({
        id,
        owner_id: a.user.id,
        storage_path: path,
        width: result.info.width,
        height: result.info.height,
      });
    if (saved.error) {
      await db.storage.from("journal-media").remove([path]);
      throw new Error();
    }
    return NextResponse.json(
      {
        id,
        width: result.info.width,
        height: result.info.height,
        url: `/api/journal/media/${id}`,
      },
      { status: 201, headers: PRIVATE_HEADERS },
    );
  } catch {
    return NextResponse.json(
      { error: "Upload a JPEG, PNG or WebP image smaller than 4 MB." },
      { status: 400, headers: PRIVATE_HEADERS },
    );
  }
}
