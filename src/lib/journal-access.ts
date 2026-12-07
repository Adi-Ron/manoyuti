import { getStaffIdentity } from "./staff";
import { staffSessionValid } from "./staff-security";
import { createServiceClient } from "./supabase/service";
import type { SupabaseClient } from "@supabase/supabase-js";
export const EDITOR_COLUMNS =
  "id,email,full_name,public_slug,bio,qualifications,public_url,photo_asset_id,is_active,created_at";
export class JournalError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export async function getJournalActor() {
  const staff = await getStaffIdentity();
  if (!staff || !(await staffSessionValid(staff.user.id))) return null;
  if (staff.role === "admin")
    return {
      user: staff.user,
      isAdmin: true,
      name: staff.name,
      membership: null,
    };
  const { data, error } = await createServiceClient()
    .from("blog_editors")
    .select(EDITOR_COLUMNS)
    .eq("id", staff.user.id)
    .eq("is_active", true)
    .maybeSingle();
  if (
    error ||
    !data ||
    data.email.toLowerCase() !== staff.user.email?.toLowerCase()
  )
    return null;
  return {
    user: staff.user,
    isAdmin: false,
    name: data.full_name,
    membership: data,
  };
}
export type JournalActor = NonNullable<
  Awaited<ReturnType<typeof getJournalActor>>
>;
export async function ownedJournalPost(
  db: SupabaseClient,
  actor: JournalActor,
  id: string,
) {
  let query = db.from("journal_posts").select("*").eq("id", id);
  if (!actor.isAdmin) query = query.eq("owner_id", actor.user.id);
  const { data, error } = await query.maybeSingle();
  if (error)
    throw new JournalError(
      "Articles are unavailable. Check the publishing migration and connection.",
      503,
    );
  if (!data) throw new JournalError("Article unavailable.", 404);
  return data;
}
