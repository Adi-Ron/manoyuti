import { redirect } from "next/navigation";
import { getAdminUser } from "@/lib/admin";
import { createServiceClient } from "@/lib/supabase/service";
import { PSYCHOLOGIST_COLUMNS, type Psychologist } from "@/lib/psychologists";
import { PeopleManager } from "./PeopleManager";
import { EditorManager } from "./EditorManager";

export const dynamic = "force-dynamic";
export default async function PeoplePage() {
  if (!(await getAdminUser())) redirect("/admin/bookings");
  let people: Psychologist[] = [];
  let ready = false;
  try {
    const { data, error } = await createServiceClient()
      .from("psychologists")
      .select(PSYCHOLOGIST_COLUMNS)
      .order("created_at", { ascending: false });
    if (!error) {
      people = data ?? [];
      ready = true;
    }
  } catch {
    /* Show an actionable setup state without creating a partial account. */
  }
  return (
    <>
      <div className="admin-top">
        <div>
          <span className="admin-eyebrow">The people behind the care</span>
          <h1>People</h1>
          <p>
            Create psychologist accounts and manage who is available for
            bookings.
          </p>
        </div>
      </div>
      <PeopleManager initialPeople={people} ready={ready} />
      <EditorManager />
    </>
  );
}
