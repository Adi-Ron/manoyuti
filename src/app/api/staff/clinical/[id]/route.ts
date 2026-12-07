import { NextRequest, NextResponse } from "next/server";
import { clinicalAccess } from "@/lib/clinical-access";
import {
  PRIVATE_HEADERS,
  encryptClientData,
  decryptClientData,
} from "@/lib/client-privacy";
import { isSameOrigin } from "@/lib/request-origin";
export async function GET(
  _request: NextRequest,
  { params: paramsPromise }: { params: Promise<{ id: string }> },
) {
  const params = await paramsPromise;
  try {
    const access = await clinicalAccess(params.id, "clinical.read");
    if (!access)
      return NextResponse.json(
        { error: "Record unavailable." },
        { status: 404, headers: PRIVATE_HEADERS },
      );
    const { data, error } = await access.db
      .from("clinical_records")
      .select("ciphertext,updated_at")
      .eq("booking_id", params.id)
      .maybeSingle();
    const files = await access.db
      .from("clinical_files")
      .select("id,metadata_ciphertext,created_at")
      .eq("booking_id", params.id)
      .order("created_at");
    if (error || files.error) throw new Error();
    return NextResponse.json(
      {
        note: data
          ? decryptClientData(
              data.ciphertext,
              `clinical:${params.id}`,
            ).toString("utf8")
          : "",
        requestNote: access.booking.note_ciphertext
          ? decryptClientData(
              access.booking.note_ciphertext,
              `booking-note:${params.id}`,
            ).toString("utf8")
          : access.booking.note || "",
        updatedAt: data?.updated_at,
        files: (files.data || []).map((file) => ({
          id: file.id,
          ...JSON.parse(
            decryptClientData(
              file.metadata_ciphertext,
              `file-meta:${file.id}`,
            ).toString("utf8"),
          ),
        })),
      },
      { headers: PRIVATE_HEADERS },
    );
  } catch {
    return NextResponse.json(
      { error: "This confidential record could not be opened." },
      { status: 503, headers: PRIVATE_HEADERS },
    );
  }
}
export async function PUT(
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
    const access = await clinicalAccess(params.id, "clinical.update");
    if (!access)
      return NextResponse.json(
        { error: "Record unavailable." },
        { status: 404, headers: PRIVATE_HEADERS },
      );
    const raw = await request.text();
    if (raw.length > 24000) throw new Error();
    const { note } = JSON.parse(raw);
    if (typeof note !== "string" || note.length > 20000) throw new Error();
    const { error } = await access.db.from("clinical_records").upsert({
      booking_id: params.id,
      ciphertext: encryptClientData(note || " ", `clinical:${params.id}`),
      updated_by: access.staff.user.id,
      updated_at: new Date().toISOString(),
    });
    if (error) throw new Error();
    return NextResponse.json({ success: true }, { headers: PRIVATE_HEADERS });
  } catch {
    return NextResponse.json(
      {
        error:
          "The note could not be saved. Check its length and your connection.",
      },
      { status: 400, headers: PRIVATE_HEADERS },
    );
  }
}
