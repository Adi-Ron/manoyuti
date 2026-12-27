import { createServiceClient } from "@/lib/supabase/service";
import { isBookingMailConfigured } from "@/lib/booking-mail";
import { waitlistSetupMissing } from "@/lib/waitlist";
import { WaitlistControls } from "./WaitlistControls";

export async function WaitlistPanel({ id }: { id: string }) {
  const db = createServiceClient();
  const { data: entry, error } = await db
    .from("appointment_waitlist")
    .select("booking_id")
    .eq("booking_id", id)
    .maybeSingle();
  if (error && waitlistSetupMissing(error.code)) return null;
  if (!entry && !isBookingMailConfigured()) return null;
  if (error) return <p>Earlier-time alerts are temporarily unavailable.</p>;
  const offers = entry
    ? await db
        .from("appointment_waitlist_offers")
        .select("id,starts_at")
        .eq("booking_id", id)
        .in("state", ["sent", "sending", "review"])
        .gt("expires_at", new Date().toISOString())
        .order("starts_at")
        .limit(5)
    : { data: [], error: null };
  if (offers.error)
    return <p>Earlier times could not be loaded. Refresh to try again.</p>;
  return (
    <WaitlistControls id={id} joined={!!entry} offers={offers.data ?? []} />
  );
}
