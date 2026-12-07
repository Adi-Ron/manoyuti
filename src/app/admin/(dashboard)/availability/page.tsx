import { redirect } from "next/navigation";
import { getStaffUser } from "@/lib/staff";
import { AvailabilityEditor } from "./AvailabilityEditor";
export const dynamic = "force-dynamic";
export default async function AvailabilityPage() {
  const staff = await getStaffUser();
  if (!staff || staff.role !== "psychologist") redirect("/admin");
  return (
    <>
      <div className="admin-top">
        <div>
          <span className="admin-eyebrow">Make room for your day</span>
          <h1>Working hours</h1>
          <p>
            Offer times that work for you. Google Calendar conflicts and
            existing appointments are kept unavailable.
          </p>
        </div>
      </div>
      <AvailabilityEditor />
    </>
  );
}
