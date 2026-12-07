import { createHmac, timingSafeEqual } from "node:crypto";

function statusSecret() {
  return (
    process.env.BOOKING_STATUS_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    ""
  );
}

export function bookingStatusToken(
  id: string,
  expires = Math.floor(Date.now() / 1000) + 7 * 86400,
): string {
  const secret = statusSecret();
  if (!secret) return "";
  return `${expires}.${createHmac("sha256", secret).update(`booking-status:${id}:${expires}`).digest("base64url")}`;
}

export function verifyBookingStatusToken(
  id: string,
  token: string | undefined | null,
): boolean {
  if (!token) return false;
  const [expires, signature, extra] = token.split(".");
  if (
    !signature ||
    extra ||
    !/^\d+$/.test(expires) ||
    Number(expires) <= Math.floor(Date.now() / 1000)
  )
    return false;
  const expected = bookingStatusToken(id, Number(expires));
  if (!expected) return false;
  const provided = Buffer.from(token);
  const actual = Buffer.from(expected);
  return provided.length === actual.length && timingSafeEqual(provided, actual);
}

export function bookingStatusUrl(id: string): string {
  const token = bookingStatusToken(id);
  if (!token) return "";
  const base =
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    (process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_URL}`
      : "http://localhost:3000");
  return `${base.replace(/\/$/, "")}/booking/status/${id}?t=${encodeURIComponent(token)}`;
}
