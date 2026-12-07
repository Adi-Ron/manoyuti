"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
type Change = {
  id: string;
  booking_id: string;
  requested_start: string;
  booking_requests: { name: string };
};
export function ChangeRequests() {
  const router = useRouter();
  const [changes, setChanges] = useState<Change[]>([]),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    fetch("/api/staff/booking-changes", { cache: "no-store" })
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error();
        if (active) setChanges(d.changes);
      })
      .catch(() => {
        if (active)
          setMessage(
            "Change requests could not be loaded. Refresh to try again.",
          );
      });
    return () => {
      active = false;
    };
  }, []);
  async function resolve(id: string, accept: boolean) {
    setBusy(true);
    setMessage("");
    try {
      const r = await fetch("/api/staff/booking-changes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id, accept }),
        }),
        d = await r.json();
      if (!r.ok) throw new Error(d.error);
      setChanges((c) => c.filter((v) => v.id !== id));
      setMessage(
        accept
          ? "New time accepted. Confirmed appointments will receive updated details; pending appointments still need confirmation."
          : "Change declined. The original appointment is unchanged.",
      );
      router.refresh();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }
  if (!changes.length && !message) return null;
  return (
    <section className="admin-panel change-requests">
      <h2>Time change requests</h2>
      {changes.map((c) => (
        <article key={c.id}>
          <div>
            <strong>{c.booking_requests.name}</strong>
            <p>
              Requested{" "}
              {new Intl.DateTimeFormat("en-IN", {
                dateStyle: "medium",
                timeStyle: "short",
                timeZone: "Asia/Kolkata",
              }).format(new Date(c.requested_start))}{" "}
              IST
            </p>
          </div>
          <div>
            <button
              className="btn"
              disabled={busy}
              onClick={() => resolve(c.id, true)}
            >
              Accept new time
            </button>
            <button
              className="admin-text-link"
              disabled={busy}
              onClick={() => resolve(c.id, false)}
            >
              Keep original time
            </button>
          </div>
        </article>
      ))}
      {message && <p role="status">{message}</p>}
    </section>
  );
}
