"use server";

import { revalidatePath } from "next/cache";
import { getStaffUser } from "@/lib/staff";
import { createServiceClient } from "@/lib/supabase/service";
import { UUID_PATTERN } from "@/lib/client-privacy";
import { auditAccess } from "@/lib/privacy-audit";
import { isBookingMailConfigured } from "@/lib/booking-mail";

export async function retryConfirmation(jobId: string) {
  const staff = await getStaffUser();
  if (!staff?.onboardingComplete || !UUID_PATTERN.test(jobId)) return "Sign in again to retry delivery.";
  if (!isBookingMailConfigured()) return "Email delivery is currently unavailable.";
  const db = createServiceClient();
  await auditAccess(db, staff.user.id, "booking.email.retry", jobId);
  const { data, error } = await db.rpc("retry_booking_confirmation", {
    p_job: jobId, p_psychologist: staff.role === "psychologist" ? staff.user.id : null,
  });
  if (error) return "Retry is unavailable. Check the daily workspace database update.";
  if (!data) return "This delivery has already changed. Refresh to see its current state.";
  revalidatePath("/admin");
  return "Confirmation queued for delivery.";
}

export async function completeSession(id: string, revision: number) {
  const staff = await getStaffUser();
  if (!staff?.onboardingComplete || !UUID_PATTERN.test(id) || !Number.isSafeInteger(revision)) return "Sign in again to update the session.";
  const db = createServiceClient();
  await auditAccess(db, staff.user.id, "booking.complete", id);
  let query = db.from("booking_requests").update({ status: "completed", revision: revision + 1 })
    .eq("id", id).eq("revision", revision).eq("status", "confirmed").lte("scheduled_end", new Date().toISOString());
  if (staff.role === "psychologist") query = query.eq("psychologist_id", staff.user.id);
  const { data, error } = await query.select("id").maybeSingle();
  if (error || !data) return "The session could not be completed. Refresh and check its time and status.";
  revalidatePath("/admin");
  revalidatePath("/admin/bookings");
  return "Session marked completed.";
}
