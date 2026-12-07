import { cookies } from "next/headers";
import { createClient } from "./supabase/server";
import { readPrivateValue, signPrivateValue } from "./client-privacy";
import { createServiceClient } from "./supabase/service";

export const STAFF_SESSION_COOKIE = "manoyuti_staff_active";
export async function staffSessionValid(userId: string) {
  const session = readPrivateValue(
    (await cookies()).get(STAFF_SESSION_COOKIE)?.value,
    "staff-session",
  );
  if (session?.user !== userId) return false;
  const { data, error } = await (
    await createClient()
  ).auth.mfa.getAuthenticatorAssuranceLevel();
  if (error || data?.currentLevel !== "aal2" || data?.nextLevel !== "aal2")
    return false;
  const { data: auth } = await (await createClient()).auth.getSession();
  try {
    const claims = JSON.parse(
      Buffer.from(
        auth.session?.access_token.split(".")[1] || "",
        "base64url",
      ).toString("utf8"),
    );
    if (claims.sub !== userId || typeof claims.session_id !== "string")
      return false;
    const checked = await createServiceClient().rpc("check_staff_session", {
      p_user: userId,
      p_session: claims.session_id,
    });
    return !checked.error && checked.data === true;
  } catch {
    return false;
  }
}
export async function activateStaffSession(userId: string) {
  (await cookies()).set(
    STAFF_SESSION_COOKIE,
    signPrivateValue({ user: userId }, "staff-session", 1800),
    {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      path: "/",
      maxAge: 1800,
    },
  );
}
