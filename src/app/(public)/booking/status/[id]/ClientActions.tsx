"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { SlotPicker } from "../../SlotPicker";
export function ClientActions({
  id,
  psychologistId,
  service,
  status,
}: {
  id: string;
  psychologistId: string | null;
  service: string;
  status: string;
}) {
  const router = useRouter();
  const [mode, setMode] = useState(""),
    [slot, setSlot] = useState(""),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  async function send(action: string) {
    setBusy(true);
    setMessage("");
    try {
      const r = await fetch(`/api/booking/${id}/manage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, slot }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      setMode("");
      setMessage(d.message);
      router.refresh();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="private-actions">
      <h2>Manage your appointment</h2>
      {["pending", "confirmed"].includes(status) && (
        <div className="private-action-buttons">
          {psychologistId && (
            <button
              type="button"
              className="clean-btn-primary"
              disabled={busy}
              onClick={() => setMode("reschedule")}
            >
              Request another time
            </button>
          )}
          <button
            type="button"
            className="booking-status-contact"
            disabled={busy}
            onClick={() => setMode("cancel")}
          >
            Cancel appointment
          </button>
        </div>
      )}
      {mode === "reschedule" && (
        <>
          <p>
            Your current appointment stays in place until your psychologist
            accepts the change.
          </p>
          <SlotPicker
            psychologistId={psychologistId!}
            service={service}
            value={slot}
            onChange={setSlot}
            excludeBooking={id}
          />
          <button
            className="clean-btn-primary"
            disabled={busy || !slot}
            onClick={() => send("reschedule")}
          >
            Send change request
          </button>
        </>
      )}
      {mode === "cancel" && (
        <div className="booking-status-note">
          <p>
            Cancel this appointment? The time will be released for another
            client.
          </p>
          <button
            className="clean-btn-primary"
            disabled={busy}
            onClick={() => send("cancel")}
          >
            Yes, cancel this appointment
          </button>
          <button
            className="booking-status-contact"
            onClick={() => setMode("")}
          >
            Keep appointment
          </button>
        </div>
      )}
      <details>
        <summary>My information</summary>
        <p>
          You can request a copy of your data or ask the practice to review its
          deletion. Some records may need to be retained for professional
          reasons.
        </p>
        <button
          className="booking-status-contact"
          disabled={busy}
          onClick={() => send("export")}
        >
          Request my data
        </button>
        <button
          className="booking-status-contact"
          disabled={busy}
          onClick={() => send("deletion")}
        >
          Request deletion review
        </button>
      </details>
      {message && <p role="status">{message}</p>}
    </section>
  );
}
