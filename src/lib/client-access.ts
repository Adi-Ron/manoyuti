import { cookies } from "next/headers";
import { readPrivateValue, signPrivateValue } from "./client-privacy";
export const CLIENT_COOKIE = "manoyuti_client_access";
export async function verifiedClientBooking(id: string) {
  return (
    readPrivateValue(
      (await cookies()).get(CLIENT_COOKIE)?.value,
      "client-access",
    )?.booking === id
  );
}
export async function activateClientBooking(id: string) {
  (await cookies()).set(
    CLIENT_COOKIE,
    signPrivateValue({ booking: id }, "client-access", 1200),
    {
      httpOnly: true,
      sameSite: "strict",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 1200,
    },
  );
}
