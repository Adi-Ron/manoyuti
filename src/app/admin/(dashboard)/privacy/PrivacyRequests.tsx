"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
type Request = {
  id: string;
  booking_id: string;
  kind: string;
  status: string;
  created_at: string;
};
export function PrivacyRequests({ requests }: { requests: Request[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  async function update(id: string, status: string) {
    setBusy(true);
    setMessage("");
    try {
      const r = await fetch("/api/admin/privacy", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id, status }),
        }),
        d = await r.json();
      if (!r.ok) throw new Error(d.error);
      setMessage(
        "Request review status saved. No client records were deleted.",
      );
      router.refresh();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="admin-panel">
      <h2>Client privacy requests</h2>
      {!requests.length ? (
        <p>No privacy requests waiting.</p>
      ) : (
        requests.map((r) => (
          <article className="privacy-request" key={r.id}>
            <div>
              <strong>
                {r.kind === "deletion"
                  ? "Deletion review"
                  : "Data copy request"}
              </strong>
              <p>Reference {r.booking_id}</p>
            </div>
            <label>
              Review status
              <select
                value={r.status}
                disabled={busy}
                onChange={(e) => update(r.id, e.target.value)}
              >
                {[
                  ["requested", "Requested"],
                  ["reviewing", "Under review"],
                  ["retention_hold", "Retention required"],
                  ["fulfilled", "Resolved outside the app"],
                ].map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </article>
        ))
      )}
      {message && <p role="status">{message}</p>}
    </section>
  );
}
