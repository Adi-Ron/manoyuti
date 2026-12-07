import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { NextRequest, NextResponse } from "next/server";
import { clinicalAccess } from "@/lib/clinical-access";
import { PRIVATE_HEADERS, encryptClientData } from "@/lib/client-privacy";
import { isSameOrigin } from "@/lib/request-origin";
export async function POST(
  request: NextRequest,
  { params: paramsPromise }: { params: Promise<{ id: string }> },
) {
  const params = await paramsPromise;
  if (!isSameOrigin(request))
    return NextResponse.json(
      { error: "Invalid request origin." },
      { status: 403 },
    );
  try {
    const access = await clinicalAccess(params.id, "clinical.file.upload");
    if (!access)
      return NextResponse.json(
        { error: "Record unavailable." },
        { status: 404, headers: PRIVATE_HEADERS },
      );
    const reader = request.body?.getReader();
    if (!reader) throw new Error();
    let size = 0;
    const chunks: Uint8Array[] = [];
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 4500000) {
        await reader.cancel();
        throw new Error();
      }
      chunks.push(value);
    }
    const form = await new Response(Buffer.concat(chunks), {
      headers: { "Content-Type": request.headers.get("content-type") || "" },
    }).formData();
    const file = form.get("file");
    if (!(file instanceof File) || file.size > 4000000 || file.size === 0)
      throw new Error();
    let content = Buffer.from(await file.arrayBuffer()),
      type = "application/pdf";
    if (content.subarray(0, 5).toString() !== "%PDF-") {
      const image = sharp(content, {
        limitInputPixels: 16000000,
        animated: false,
      });
      const meta = await image.metadata();
      if (!["jpeg", "png", "webp"].includes(meta.format || ""))
        throw new Error();
      content = await image
        .rotate()
        .resize(1600, 1600, { fit: "inside", withoutEnlargement: true })
        .webp()
        .toBuffer();
      type = "image/webp";
    }
    const id = randomUUID(),
      path = `${params.id}/${id}.enc`;
    const metadata = {
      name:
        file.name.replace(/[^a-zA-Z0-9 ._-]/g, "").slice(0, 100) ||
        "Private document",
      type,
    };
    const encrypted = encryptClientData(content, `file:${id}`);
    const uploaded = await access.db.storage
      .from("clinical-files")
      .upload(path, Buffer.from(encrypted), {
        contentType: "application/octet-stream",
        upsert: false,
      });
    if (uploaded.error) throw new Error();
    const { error } = await access.db.from("clinical_files").insert({
      id,
      booking_id: params.id,
      storage_path: path,
      metadata_ciphertext: encryptClientData(
        JSON.stringify(metadata),
        `file-meta:${id}`,
      ),
      uploaded_by: access.staff.user.id,
    });
    if (error) {
      await access.db.storage.from("clinical-files").remove([path]);
      throw new Error();
    }
    return NextResponse.json({ success: true }, { headers: PRIVATE_HEADERS });
  } catch {
    return NextResponse.json(
      { error: "Upload a PDF, JPEG, PNG or WebP file smaller than 4 MB." },
      { status: 400, headers: PRIVATE_HEADERS },
    );
  }
}
