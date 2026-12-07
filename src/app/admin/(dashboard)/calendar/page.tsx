import { redirect } from "next/navigation";
import { getStaffUser } from "@/lib/staff";
import { CalendarView } from "./CalendarView";

export const dynamic = "force-dynamic";
export default async function CalendarPage({
  searchParams: searchPromise,
}: {
  searchParams: Promise<{ google?: string }>;
}) {
  const searchParams = await searchPromise;
  const staff = await getStaffUser();
  if (!staff) redirect("/admin/login");
  if (!staff.onboardingComplete) redirect("/admin/onboarding");
  return (
    <>
      <div className="admin-top">
        <div>
          <span className="admin-eyebrow">A little space for your day</span>
          <h1>
            {staff.role === "admin" ? "Practice calendar" : "My calendar"}
          </h1>
          <p>
            {staff.role === "admin"
              ? "Confirmed sessions across the practice. Personal Google calendars remain private."
              : "Your sessions, meetings and room to pause, in one place."}
          </p>
        </div>
      </div>
      <CalendarView
        isAdmin={staff.role === "admin"}
        googleResult={searchParams.google}
      />
    </>
  );
}
