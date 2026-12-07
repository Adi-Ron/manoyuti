import { cache } from "react";
import { getAdminUser } from "./admin";
import { createClient } from "./supabase/server";
import { createServiceClient } from "./supabase/service";
import { assignedPsychologist } from "./psychologists";
import { staffSessionValid } from "./staff-security";

export const getStaffIdentity = cache(async () => {
  const admin = await getAdminUser(true);
  if (admin)
    return {
      ...admin,
      role: "admin" as const,
      name: admin.profile?.full_name || "Administrator",
      psychologist: null,
      onboardingComplete: true,
    };
  const {
    data: { user },
  } = await (await createClient()).auth.getUser();
  if (!user) return null;
  // Read current database state on every request, including account deactivation.
  try {
    const psychologist = await assignedPsychologist(
      createServiceClient(),
      user.id,
    );
    if (
      psychologist?.is_active &&
      psychologist.email.toLowerCase() === user.email?.toLowerCase()
    )
      return {
        user,
        profile: null,
        role: "psychologist" as const,
        email: psychologist.email,
        name: psychologist.full_name,
        psychologist,
        onboardingComplete: Boolean(psychologist.onboarding_completed_at),
      };
  } catch {
    /* Editorial membership is a separate role, checked below. */
  }
  try {
    const { data, error } = await createServiceClient()
      .from("blog_editors")
      .select("id,email,full_name,is_active")
      .eq("id", user.id)
      .maybeSingle();
    if (
      error ||
      !data?.is_active ||
      data.email.toLowerCase() !== user.email?.toLowerCase()
    )
      return null;
    return {
      user,
      profile: null,
      role: "editor" as const,
      email: data.email,
      name: data.full_name,
      psychologist: null,
      onboardingComplete: true,
    };
  } catch {
    return null;
  }
});

export const getStaffUser = cache(async () => {
  const staff = await getStaffIdentity();
  // Existing practice routes treat non-psychologists as administrators. Never return editorial-only users here.
  if (!staff || staff.role === "editor") return null;
  return (await staffSessionValid(staff.user.id)) ? staff : null;
});
