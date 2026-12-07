/* Owner-run backfill. Run with node --env-file=.env.local; never logs note contents. */
const { createClient } = require("@supabase/supabase-js");
const { createCipheriv, randomBytes } = require("node:crypto");
async function main() {
  const key = Buffer.from(
    process.env.CLIENT_DATA_ENCRYPTION_KEY || "",
    "base64",
  );
  if (
    key.length !== 32 ||
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.SUPABASE_SERVICE_ROLE_KEY
  )
    throw new Error(
      "Database access and the stable client encryption key are required.",
    );
  const db = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  let count = 0;
  for (;;) {
    const { data, error } = await db
      .from("booking_requests")
      .select("id,note,note_ciphertext")
      .not("note", "is", null)
      .limit(100);
    if (error)
      throw new Error(
        "Could not read legacy notes. Check the migration and credentials.",
      );
    if (!data.length) break;
    for (const row of data) {
      if (row.note_ciphertext)
        throw new Error(
          "A record has both plaintext and ciphertext. Review it before continuing; no data was overwritten.",
        );
      const iv = randomBytes(12),
        cipher = createCipheriv("aes-256-gcm", key, iv);
      cipher.setAAD(Buffer.from(`manoyuti:client:v1:booking-note:${row.id}`));
      const encrypted = Buffer.concat([
        cipher.update(row.note || " ", "utf8"),
        cipher.final(),
      ]);
      const value = [
        "v1",
        iv.toString("base64url"),
        cipher.getAuthTag().toString("base64url"),
        encrypted.toString("base64url"),
      ].join(".");
      const saved = await db
        .from("booking_requests")
        .update({ note: null, note_ciphertext: value })
        .eq("id", row.id)
        .eq("note", row.note)
        .is("note_ciphertext", null)
        .select("id")
        .maybeSingle();
      if (saved.error || !saved.data)
        throw new Error(
          "A legacy note changed during the backfill. Stop and review before rerunning.",
        );
      count++;
    }
  }
  console.log(
    `Legacy note backfill complete. Encrypted ${count} notes; no plaintext notes remain.`,
  );
}
main().catch(() => {
  console.error(
    "Backfill stopped. Check the migration, key, database access and any concurrent note edits. No client contents were logged.",
  );
  process.exitCode = 1;
});
