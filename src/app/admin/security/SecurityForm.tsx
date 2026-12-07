"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
export function SecurityForm() {
  const router = useRouter();
  const [factor, setFactor] = useState(""),
    [qr, setQr] = useState(""),
    [secret, setSecret] = useState(""),
    [code, setCode] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(true),
    [enrollable, setEnrollable] = useState(false);
  useEffect(() => {
    let active = true;
    fetch("/api/staff/security", { cache: "no-store" })
      .then(async (r) => {
        const data = await r.json();
        if (!r.ok) throw new Error(data.error);
        if (active) {
          setFactor(data.factors[0]?.id || "");
          setEnrollable(!data.factors.length);
        }
      })
      .catch(() => {
        if (active)
          setMessage(
            "Security settings could not be loaded. Refresh to try again.",
          );
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, []);
  async function send(action: "enroll" | "verify") {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/staff/security", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, factorId: factor, code }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      if (action === "enroll") {
        setFactor(data.id);
        setQr(data.qr);
        setSecret(data.secret);
      } else {
        router.replace(data.destination);
        router.refresh();
      }
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="admin-form">
      {enrollable && !factor && (
        <button className="btn" disabled={busy} onClick={() => send("enroll")}>
          Set up two-factor authentication
        </button>
      )}
      {qr && (
        <>
          <p>
            Scan this code with Google Authenticator, Microsoft Authenticator or
            another authenticator app.
          </p>
          {/* Provider-generated data URI, shown only to the authenticated owner. */}
          <img
            src={qr}
            width={200}
            height={200}
            alt="Scan this code in your authenticator app"
          />
          <details>
            <summary>Enter a setup key instead</summary>
            <code className="security-secret">{secret}</code>
          </details>
          <p>
            Keep this setup key in your password manager for recovery. Never
            share it.
          </p>
        </>
      )}
      {factor && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send("verify");
          }}
        >
          <div className="field">
            <label htmlFor="mfa-code">Authenticator code</label>
            <input
              id="mfa-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              required
            />
          </div>
          <button className="btn" disabled={busy || code.length !== 6}>
            {busy ? "Checking…" : "Verify and continue"}
          </button>
        </form>
      )}
      {message && (
        <p role="alert" className="admin-error">
          {message}
        </p>
      )}
      <p className="admin-hint">
        Lost access? Contact the practice owner. Two-factor authentication
        cannot be removed through this screen.
      </p>
    </div>
  );
}
