import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { processAppointmentJobs } from "@/lib/appointment-jobs";
import { PRIVATE_HEADERS } from "@/lib/client-privacy";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
export async function POST(request: NextRequest) {
  const key = process.env.APPOINTMENT_WORKER_SECRET?.trim(),
    given = request.headers.get("authorization") || "";
  const expected = key ? `Bearer ${key}` : "";
  const actualBytes = Buffer.from(given),
    expectedBytes = Buffer.from(expected);
  if (
    !expected ||
    actualBytes.length !== expectedBytes.length ||
    !timingSafeEqual(actualBytes, expectedBytes)
  )
    return NextResponse.json(
      { error: "Unauthorized." },
      { status: 401, headers: PRIVATE_HEADERS },
    );
  try {
    return NextResponse.json(
      await processAppointmentJobs(createServiceClient()),
      { headers: PRIVATE_HEADERS },
    );
  } catch {
    return NextResponse.json(
      { error: "Appointment delivery needs review." },
      { status: 503, headers: PRIVATE_HEADERS },
    );
  }
}
