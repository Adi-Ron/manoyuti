import type { SupabaseClient } from "@supabase/supabase-js";
import { privateHash } from "./client-privacy";
export class PrivacyAccessError extends Error {
  constructor(
    message: string,
    public status = 503,
  ) {
    super(message);
  }
}

export async function auditAccess(
  db: SupabaseClient,
  actorId: string | null,
  action: string,
  recordId: string | null,
  outcome = "allowed",
) {
  const { error } = await db
    .from("privacy_audit")
    .insert({ actor_id: actorId, action, record_id: recordId, outcome });
  if (error)
    throw new Error("Private access could not be recorded. Please try again.");
}
/** Shared database counter, not an in-memory counter that resets on each serverless instance. */
export async function rateLimit(
  db: SupabaseClient,
  scope: string,
  identifier: string,
  maximum: number,
  seconds: number,
) {
  const { data, error } = await db.rpc("consume_private_rate_limit", {
    p_key: privateHash(`${scope}:${identifier}`),
    p_limit: maximum,
    p_seconds: seconds,
  });
  if (error)
    throw new PrivacyAccessError(
      "Private access is temporarily unavailable. Please try again later.",
    );
  if (data !== true)
    throw new PrivacyAccessError(
      "Too many attempts. Please try again later.",
      429,
    );
}
