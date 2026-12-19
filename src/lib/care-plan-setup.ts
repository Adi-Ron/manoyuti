import "server-only";
import { createServiceClient } from "@/lib/supabase/service";

export async function carePlansReady(
  db = createServiceClient(),
): Promise<boolean> {
  try {
    const { data, error } = await db.rpc("care_plan_booking_ready");
    return !error && data === true;
  } catch {
    return false;
  }
}
