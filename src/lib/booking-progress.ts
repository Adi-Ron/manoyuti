import type { SupabaseClient } from "@supabase/supabase-js";
import type { CarePlan } from "./care-plans";

export type PlanProgress = {
  plan: CarePlan;
  completed: number;
  scheduled: number;
  pending: number;
  remaining: number;
  active: boolean;
  next_at: string | null;
  visits: { id: string; status: string; at: string | null }[];
};

/** Called only after verifying the private session for this particular booking. */
export async function bookingProgress(db: SupabaseClient, source: string): Promise<PlanProgress | null> {
  const { data, error } = await db.rpc("booking_plan_progress", { p_source: source });
  if (error) {
    // A staged release can precede the additive migration.
    if (error.code === "PGRST202" || error.code === "42883") return null;
    throw new Error("Your care plan could not be loaded.");
  }
  if (!data) return null;
  return { ...data, remaining: Math.max(0, data.plan.sessions - data.completed - data.scheduled - data.pending) };
}
