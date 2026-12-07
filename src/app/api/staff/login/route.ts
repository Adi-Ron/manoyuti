import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { rateLimit } from "@/lib/privacy-audit";
import { PRIVATE_HEADERS } from "@/lib/client-privacy";
import { isSameOrigin } from "@/lib/request-origin";
export async function POST(request: NextRequest) {
  if (!isSameOrigin(request))
    return NextResponse.json(
      { error: "Invalid request origin." },
      { status: 403 },
    );
  try {
    const raw = await request.text();
    if (raw.length > 1000) throw new Error();
    const { email, password } = JSON.parse(raw);
    if (
      typeof email !== "string" ||
      email.length > 254 ||
      typeof password !== "string" ||
      password.length > 128
    )
      throw new Error();
    const db = createServiceClient();
    await rateLimit(
      db,
      "staff-login-ip",
      request.headers.get("x-forwarded-for")?.split(",")[0] || "unknown",
      15,
      900,
    );
    await rateLimit(
      db,
      "staff-login-account",
      email.trim().toLowerCase(),
      8,
      900,
    );
    const { error } = await (
      await createClient()
    ).auth.signInWithPassword({ email: email.trim(), password });
    if (error) throw new Error();
    return NextResponse.json({ success: true }, { headers: PRIVATE_HEADERS });
  } catch {
    return NextResponse.json(
      {
        error:
          "Sign-in failed or too many attempts. Check your details and try again later.",
      },
      { status: 401, headers: PRIVATE_HEADERS },
    );
  }
}
