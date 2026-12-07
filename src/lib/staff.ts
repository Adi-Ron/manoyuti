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
      !psychologist?.is_active ||
      psychologist.email.toLowerCase() !== user.email?.toLowerCase()
    )
      return null;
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
    return null;
  }
});

export const getStaffUser = cache(async () => {
  const staff = await getStaffIdentity();
  return staff && (await staffSessionValid(staff.user.id)) ? staff : null;
});
