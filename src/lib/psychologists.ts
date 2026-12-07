import type { SupabaseClient } from "@supabase/supabase-js";

export interface Psychologist {
  id: string;
  full_name: string;
  email: string;
  bio: string;
  is_active: boolean;
  created_at: string;
  contact_email?: string | null;
  age?: number | null;
  specialisation?: string | null;
  experience_band?: string | null;
  photo_path?: string | null;
  onboarding_completed_at?: string | null;
  updated_at?: string;
}
export type PublicPsychologist = Pick<
  Psychologist,
  "id" | "full_name" | "bio" | "specialisation" | "experience_band"
> & { photo_url?: string };
export const PSYCHOLOGIST_COLUMNS =
  "id,full_name,email,bio,is_active,created_at,contact_email,age,specialisation,experience_band,photo_path,onboarding_completed_at,updated_at";
export const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** This lookup uses the trusted server client; callers must authorize the session first. */
export async function assignedPsychologist(
  db: SupabaseClient,
  id?: string | null,
) {
  if (!id) return null;
  const { data, error } = await db
    .from("psychologists")
    .select(PSYCHOLOGIST_COLUMNS)
    .eq("id", id)
    .maybeSingle();
  if (error)
    throw new PeopleError(
      "The psychologist list is temporarily unavailable. Please try again.",
      503,
    );
  if (!data)
    throw new PeopleError(
      "This psychologist is unavailable. Please choose another psychologist.",
      400,
    );
  return data as Psychologist;
}

export class PeopleError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

export function validatePsychologist(input: unknown, creating: boolean) {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new PeopleError("Please provide the psychologist’s details.");
  const body = input as Record<string, unknown>;
  const full_name =
    typeof body.full_name === "string" ? body.full_name.trim() : "";
  const bio = typeof body.bio === "string" ? body.bio.trim() : "";
  if (!full_name || full_name.length > 120)
    throw new PeopleError("Enter a name of up to 120 characters.");
  if (bio.length > 500)
    throw new PeopleError("Keep the introduction within 500 characters.");
  if (body.is_active !== undefined && typeof body.is_active !== "boolean")
    throw new PeopleError("Choose whether this psychologist is active.");
  const email =
    typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (
    creating &&
    (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)
  )
    throw new PeopleError("Enter a valid email address.");
  if (creating && (password.length < 12 || password.length > 128))
    throw new PeopleError("Use an initial password of 12–128 characters.");
  return { full_name, bio, is_active: body.is_active ?? true, email, password };
}

/** Passwords go only to Supabase Auth, never into public profile data or responses. */
export async function createPsychologist(db: SupabaseClient, input: unknown) {
  const details = validatePsychologist(input, true);
  const { error: setupError } = await db
    .from("psychologists")
    .select(PSYCHOLOGIST_COLUMNS)
    .limit(0);
  if (setupError)
    throw new PeopleError(
      "People management needs its database update. No account has been created.",
      503,
    );
  const { data, error } = await db.auth.admin.createUser({
    email: details.email,
    password: details.password,
    email_confirm: true,
  });
  if (error || !data.user) {
    if (error?.status === 422 || error?.code === "email_exists")
      throw new PeopleError(
        "This email already has an account, or the password does not meet the account requirements. Use a different email or a stronger password.",
        409,
      );
    throw new PeopleError(
      "The account could not be created. Check the details and try again.",
      503,
    );
  }
  const { data: psychologist, error: profileError } = await db
    .from("psychologists")
    .insert({
      id: data.user.id,
      full_name: details.full_name,
      email: details.email,
      bio: details.bio,
      is_active: true,
    })
    .select(PSYCHOLOGIST_COLUMNS)
    .single();
  if (profileError || !psychologist) {
    const { error: cleanupError } = await db.auth.admin.deleteUser(
      data.user.id,
    );
    throw new PeopleError(
      cleanupError
        ? "The login was created but its profile could not be saved. Contact support before retrying this email."
        : "The account could not be saved. Please try again.",
      503,
    );
  }
  return psychologist as Psychologist;
}
