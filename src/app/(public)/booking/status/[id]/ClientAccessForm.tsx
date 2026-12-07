"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
export function ClientAccessForm({ id }: { id: string }) {
  const router = useRouter();
  const [email, setEmail] = useState(""),
    [code, setCode] = useState(""),
    [requested, setRequested] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  async function send(action: string) {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(`/api/booking/${id}/access`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, email, code }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      if (action === "verify") router.refresh();
      else {
        setRequested(true);
        setMessage(data.message);
      }
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      className="private-form"
      onSubmit={(e) => {
        e.preventDefault();
        send(requested ? "verify" : "request");
      }}
    >
      <div className="field">
        <label htmlFor="client-email">Email used for this booking</label>
        <input
          id="client-email"
          type="email"
          autoComplete="email"
          required
          maxLength={254}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          disabled={requested}
        />
      </div>
      {requested && (
        <div className="field">
          <label htmlFor="client-code">Six-digit email code</label>
          <input
            id="client-code"
            autoComplete="one-time-code"
            inputMode="numeric"
            pattern="[0-9]{6}"
            required
            value={code}
            maxLength={6}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
          />
        </div>
      )}
      <button className="clean-btn-primary" disabled={busy}>
        {busy
          ? "Please wait…"
          : requested
            ? "Verify and view appointment"
            : "Email me a verification code"}
      </button>
      {requested && (
        <button
          type="button"
          className="booking-status-contact"
          disabled={busy}
          onClick={() => {
            setRequested(false);
            setCode("");
          }}
        >
          Use a different email or request another code
        </button>
      )}
      {message && <p role="status">{message}</p>}
      <p className="booking-status-privacy">
        For your privacy, this page shows no client details until you verify
        your email. Access expires after 20 minutes.
      </p>
    </form>
  );
}
