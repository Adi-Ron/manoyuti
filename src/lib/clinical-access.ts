import { getStaffUser } from "./staff";
import { createServiceClient } from "./supabase/service";
import { auditAccess } from "./privacy-audit";
import { UUID_PATTERN } from "./client-privacy";
export async function clinicalAccess(id: string, action: string) {
  const staff = await getStaffUser();
  if (!staff || !UUID_PATTERN.test(id)) return null;
  const db = createServiceClient();
  if (staff.role !== "psychologist") {
    await auditAccess(db, staff.user.id, action, id, "denied");
    return null;
  }
  const { data, error } = await db
    .from("booking_requests")
    .select("id,note_ciphertext,note")
    .eq("id", id)
    .eq("psychologist_id", staff.user.id)
    .maybeSingle();
  if (error || !data) {
    await auditAccess(db, staff.user.id, action, id, "denied");
    return null;
  }
  await auditAccess(db, staff.user.id, action, id);
  return { staff, db, booking: data };
}
