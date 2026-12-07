import { randomInt, randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createServiceClient } from "@/lib/supabase/service";
import {
  PRIVATE_HEADERS,
  privateHash,
  UUID_PATTERN,
  signPrivateValue,
  readPrivateValue,
} from "@/lib/client-privacy";
import { activateClientBooking } from "@/lib/client-access";
import { auditAccess, rateLimit } from "@/lib/privacy-audit";
import { deliverPrivateEmail } from "@/lib/booking-mail";
import { isSameOrigin } from "@/lib/request-origin";

export async function POST(
  request: NextRequest,
  { params: paramsPromise }: { params: Promise<{ id: string }> },
) {
  const params = await paramsPromise;
  if (!isSameOrigin(request) || !UUID_PATTERN.test(params.id))
    return NextResponse.json(
      { error: "Invalid access request." },
      { status: 400, headers: PRIVATE_HEADERS },
    );
  try {
    const raw = await request.text();
    if (raw.length > 600) throw new Error("Invalid access request.");
    const body = JSON.parse(raw),
      db = createServiceClient();
    const ip =
      request.headers.get("x-forwarded-for")?.split(",")[0] || "unknown";
    await rateLimit(db, "client-access-ip", ip, 20, 600);
    if (body.action === "verify") {
      if (typeof body.code !== "string" || !/^\d{6}$/.test(body.code))
        throw new Error("Enter the six-digit code.");
      const challenge = readPrivateValue(
        (await cookies()).get("manoyuti_client_challenge")?.value,
        "client-challenge",
      );
      if (challenge?.booking !== params.id || typeof challenge.id !== "string")
        throw new Error("Request a new code. This attempt has expired.");
      const { data, error } = await db.rpc("verify_booking_access_code", {
        p_id: challenge.id,
        p_hash: privateHash(`code:${challenge.id}:${body.code}`),
      });
      if (error || data !== params.id) {
        await auditAccess(db, null, "client.verify", params.id, "denied");
        throw new Error(
          "That code is incorrect or expired. Request a new code after five attempts.",
        );
      }
      await auditAccess(db, null, "client.verify", params.id);
      await activateClientBooking(params.id);
      (await cookies()).delete("manoyuti_client_challenge");
      return NextResponse.json({ success: true }, { headers: PRIVATE_HEADERS });
    }
    if (
      body.action !== "request" ||
      typeof body.email !== "string" ||
      body.email.length > 254
    )
      throw new Error("Enter the email used for this booking.");
    await rateLimit(db, "client-code", params.id, 3, 600);
    const id = randomUUID(),
      code = String(randomInt(100000, 1000000));
    const { data: booking } = await db
      .from("booking_requests")
      .select("id,email")
      .eq("id", params.id)
      .eq("email", body.email.trim().toLowerCase())
      .maybeSingle();
    if (booking) {
      const { error } = await db.from("booking_access_codes").insert({
        id,
        booking_id: params.id,
        code_hash: privateHash(`code:${id}:${code}`),
      });
      if (error) throw new Error("Access is temporarily unavailable.");
      await deliverPrivateEmail(
        booking.email,
        "Your verification code",
        `Your code is ${code}. It expires in 10 minutes and can be used once. If you did not request this, ignore this email.`,
        `access-${id}`,
      );
    }
    // Identical result, including an opaque challenge, for wrong email/nonexistent booking.
    (await cookies()).set(
      "manoyuti_client_challenge",
      signPrivateValue({ id, booking: params.id }, "client-challenge", 600),
      {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "strict",
        path: "/",
        maxAge: 600,
      },
    );
    return NextResponse.json(
      {
        message:
          "If these details match a booking, a code has been sent to that email. Check your inbox and spam folder.",
      },
      { headers: PRIVATE_HEADERS },
    );
  } catch (e) {
    return NextResponse.json(
      {
        error:
          e instanceof Error
            ? e.message
            : "Private access is temporarily unavailable.",
      },
      { status: 400, headers: PRIVATE_HEADERS },
    );
  }
}
