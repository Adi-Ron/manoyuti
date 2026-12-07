import { NextRequest, NextResponse } from "next/server";
import { clinicalAccess } from "@/lib/clinical-access";
import {
  PRIVATE_HEADERS,
  UUID_PATTERN,
  decryptClientData,
} from "@/lib/client-privacy";
export async function GET(
  _request: NextRequest,
  {
    params: paramsPromise,
  }: { params: Promise<{ id: string; fileId: string }> },
) {
  const params = await paramsPromise;
  try {
    const access = await clinicalAccess(params.id, "clinical.file.download");
    if (!access || !UUID_PATTERN.test(params.fileId))
      return NextResponse.json(
        { error: "File unavailable." },
        { status: 404, headers: PRIVATE_HEADERS },
      );
    const { data, error } = await access.db
      .from("clinical_files")
      .select("storage_path,metadata_ciphertext")
      .eq("id", params.fileId)
      .eq("booking_id", params.id)
      .maybeSingle();
    if (error || !data) throw new Error();
    const file = await access.db.storage
      .from("clinical-files")
      .download(data.storage_path);
    if (file.error || !file.data) throw new Error();
    const bytes = decryptClientData(
        await file.data.text(),
        `file:${params.fileId}`,
      ),
      meta = JSON.parse(
        decryptClientData(
          data.metadata_ciphertext,
          `file-meta:${params.fileId}`,
        ).toString("utf8"),
      );
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        ...PRIVATE_HEADERS,
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename="${String(meta.name).replace(/[^a-zA-Z0-9 ._-]/g, "")}"`,
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "File unavailable." },
      { status: 404, headers: PRIVATE_HEADERS },
    );
  }
}
