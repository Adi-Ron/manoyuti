import { redirect } from "next/navigation";
import { getAdminUser } from "@/lib/admin";
import { createServiceClient } from "@/lib/supabase/service";
import { auditAccess } from "@/lib/privacy-audit";
import { PrivacyRequests } from "./PrivacyRequests";
import { isBookingMailConfigured } from "@/lib/booking-mail";
export const dynamic = "force-dynamic";
export default async function PrivacyPage() {
  const admin = await getAdminUser();
  if (!admin) redirect("/admin");
  const db = createServiceClient();
  await auditAccess(db, admin.user.id, "privacy.dashboard.read", null);
  const [requests, audit, jobs] = await Promise.all([
    db
      .from("privacy_requests")
      .select("id,booking_id,kind,status,created_at")
      .order("created_at", { ascending: false })
      .limit(100),
    db
      .from("privacy_audit")
      .select("id,actor_id,record_id,action,outcome,created_at")
      .order("created_at", { ascending: false })
      .limit(100),
    db
      .from("appointment_outbox")
      .select("id,booking_id,kind,state,due_at")
      .in("state", ["review", "unavailable"])
      .order("due_at")
      .limit(50),
  ]);
  return (
    <>
      <div className="admin-top">
        <div>
          <span className="admin-eyebrow">Confidential by design</span>
          <h1>Privacy &amp; access</h1>
          <p>
            Review client requests, access history and delivery issues. Clinical
            notes and files stay with the assigned psychologist.
          </p>
        </div>
      </div>
      <section className="admin-panel">
        <h2>Retention controls</h2>
        <p>
          Automatic permanent deletion is disabled. Review each client request
          against your professional record-keeping requirements before taking
          action.
        </p>
        <p className="admin-hint">
          {isBookingMailConfigured()
            ? "Email provider configured."
            : "Email delivery is not configured."}{" "}
          Reminders also require the protected appointment worker to run on a
          schedule.
        </p>
      </section>
      {requests.error || audit.error || jobs.error ? (
        <p className="admin-error" role="alert">
          Privacy controls need their database migration, or the database is
          unavailable.
        </p>
      ) : (
        <>
          <PrivacyRequests requests={requests.data || []} />
          <section className="admin-panel">
            <h2>Delivery needs attention</h2>
            {!jobs.data?.length ? (
              <p>No delivery issues are currently recorded.</p>
            ) : (
              <ul>
                {jobs.data.map((j) => (
                  <li key={j.id}>
                    {j.kind.replaceAll("_", " ")} · {j.state} · Reference{" "}
                    {j.booking_id}
                  </li>
                ))}
              </ul>
            )}
            <p className="admin-hint">
              Messages marked “review” may already have reached the recipient.
              Check the provider before retrying. Google sync errors need the
              connected account owner’s attention.
            </p>
          </section>
          <section className="admin-panel">
            <h2>Recent access history</h2>
            <p className="admin-hint">
              Latest 100 actions. Client contents are never copied into this
              log.
            </p>
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>When</th>
                    <th>Action</th>
                    <th>Result</th>
                    <th>Actor</th>
                    <th>Record</th>
                  </tr>
                </thead>
                <tbody>
                  {audit.data?.map((a) => (
                    <tr key={a.id}>
                      <td>
                        {new Date(a.created_at).toLocaleString("en-IN", {
                          timeZone: "Asia/Kolkata",
                        })}{" "}
                        IST
                      </td>
                      <td>{a.action}</td>
                      <td>{a.outcome}</td>
                      <td>{a.actor_id || "Verified client / public access"}</td>
                      <td>{a.record_id || "List or account action"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </>
  );
}
