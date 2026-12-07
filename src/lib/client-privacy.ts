import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

function encryptionKey() {
  const key = Buffer.from(
    process.env.CLIENT_DATA_ENCRYPTION_KEY || "",
    "base64",
  );
  if (key.length !== 32)
    throw new Error("Confidential record storage is not configured.");
  return key;
}
export function clientEncryptionReady() {
  try {
    encryptionKey();
    return true;
  } catch {
    return false;
  }
}
export function encryptClientData(value: string | Buffer, context: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  cipher.setAAD(Buffer.from(`manoyuti:client:v1:${context}`));
  const encrypted = Buffer.concat([cipher.update(value), cipher.final()]);
  return [
    "v1",
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    encrypted.toString("base64url"),
  ].join(".");
}
export function decryptClientData(value: string, context: string): Buffer {
  const [version, iv, tag, encrypted, extra] = value.split(".");
  if (version !== "v1" || !iv || !tag || !encrypted || extra)
    throw new Error("Confidential record could not be opened.");
  const cipher = createDecipheriv(
    "aes-256-gcm",
    encryptionKey(),
    Buffer.from(iv, "base64url"),
  );
  cipher.setAAD(Buffer.from(`manoyuti:client:v1:${context}`));
  cipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([
    cipher.update(Buffer.from(encrypted, "base64url")),
    cipher.final(),
  ]);
}
function signingKey() {
  const key =
    process.env.CLIENT_SESSION_SECRET ||
    process.env.BOOKING_STATUS_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("Private access is not configured.");
  return key;
}
export function privateHash(value: string) {
  return createHmac("sha256", signingKey()).update(value).digest("hex");
}
export function signPrivateValue(
  value: Record<string, unknown>,
  purpose: string,
  seconds: number,
  now = Date.now(),
) {
  const body = Buffer.from(
    JSON.stringify({ ...value, exp: Math.floor(now / 1000) + seconds }),
  ).toString("base64url");
  return `${body}.${privateHash(`${purpose}:${body}`)}`;
}
export function readPrivateValue(
  value: string | undefined,
  purpose: string,
  now = Date.now(),
): Record<string, unknown> | null {
  try {
    const [body, signature, extra] = (value || "").split(".");
    if (!body || !signature || extra) return null;
    const expected = Buffer.from(privateHash(`${purpose}:${body}`));
    const actual = Buffer.from(signature);
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual))
      return null;
    const data = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (!Number.isFinite(data.exp) || data.exp <= Math.floor(now / 1000))
      return null;
    return data;
  } catch {
    return null;
  }
}
export const PRIVATE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
};
export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
