"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const when = new Intl.DateTimeFormat("en-IN", {
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Kolkata",
});

export function WaitlistControls({
  id,
  joined,
  offers,
}: {
  id: string;
  joined: boolean;
  offers: { id: string; starts_at: string }[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [choice, setChoice] = useState("");
  const [feedback, setFeedback] = useState("");
  async function change(action: string, offerId?: string) {
    setBusy(true);
    setFeedback("");
    try {
      const response = await fetch(`/api/booking/${id}/waitlist`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, offerId }),
      });
      const body = await response.json();
      setFeedback(response.ok ? body.message : body.error);
      setChoice("");
      router.refresh();
    } catch {
      setFeedback(
        "Please refresh your appointment page to check the latest status.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      id="earlier-times"
      className="private-actions waitlist-panel"
      aria-labelledby="waitlist-title"
    >
      <h2 id="waitlist-title">Earlier appointment times</h2>
      <p>
        {joined
          ? "Alerts are on. We’ll email you when an earlier time opens with your psychologist."
          : "Get an email if your psychologist has an earlier opening. You choose whether to move."}
      </p>
      {offers.map((offer) => (
        <div key={offer.id} className="booking-status-session">
          <strong>{when.format(new Date(offer.starts_at))} IST</strong>
          {choice === offer.id ? (
            <>
              <p>Switch to this time and release your current appointment?</p>
              <div className="private-action-buttons">
                <button
                  className="clean-btn-primary"
                  disabled={busy}
                  onClick={() => change("accept", offer.id)}
                >
                  Confirm switch
                </button>
                <button
                  className="booking-status-contact"
                  disabled={busy}
                  onClick={() => setChoice("")}
                >
                  Go back
                </button>
              </div>
            </>
          ) : (
            <div className="private-action-buttons">
              <button
                className="clean-btn-primary"
                disabled={busy}
                onClick={() => setChoice(offer.id)}
              >
                Choose this time
              </button>
              <button
                className="booking-status-contact"
                disabled={busy}
                onClick={() => change("decline", offer.id)}
              >
                Dismiss offer
              </button>
            </div>
          )}
        </div>
      ))}
      <button
        className={joined ? "booking-status-contact" : "clean-btn-primary"}
        disabled={busy}
        onClick={() => change(joined ? "leave" : "join")}
      >
        {joined ? "Turn alerts off" : "Notify me of earlier times"}
      </button>
      {feedback && <p role="status">{feedback}</p>}
    </section>
  );
}
