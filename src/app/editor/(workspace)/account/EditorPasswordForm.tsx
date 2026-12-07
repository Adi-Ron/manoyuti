"use client";
import { useState } from "react";
export function EditorPasswordForm() {
  const [password, setPassword] = useState(""),
    [confirm, setConfirm] = useState(""),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (password !== confirm) {
      setMessage("The passwords do not match.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const r = await fetch("/api/editor/password", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ password }),
        }),
        d = await r.json();
      if (!r.ok) throw new Error(d.error);
      setPassword("");
      setConfirm("");
      setMessage("Password updated.");
    } catch (e) {
      setMessage(
        e instanceof Error ? e.message : "Your password could not be updated.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="editor-panel editor-profile-panel">
      <h2>Change password</h2>
      <form onSubmit={save}>
        <div className="editor-field">
          <label htmlFor="editor-password">New password</label>
          <input
            id="editor-password"
            type="password"
            autoComplete="new-password"
            minLength={12}
            maxLength={128}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        <div className="editor-field">
          <label htmlFor="editor-confirm-password">Confirm new password</label>
          <input
            id="editor-confirm-password"
            type="password"
            autoComplete="new-password"
            required
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
          />
        </div>
        <button className="btn" disabled={busy}>
          {busy ? "Updating…" : "Update password"}
        </button>
        {message && <p role="status">{message}</p>}
      </form>
    </section>
  );
}
