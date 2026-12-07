"use client";
import { useEffect, useState } from "react";
type Editor = {
  id: string;
  full_name: string;
  email: string;
  is_active: boolean;
};
export function EditorManager() {
  const [editors, setEditors] = useState<Editor[]>([]),
    [ready, setReady] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  useEffect(() => {
    const c = new AbortController();
    fetch("/api/admin/editors", { cache: "no-store", signal: c.signal })
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error);
        setEditors(d.editors);
        setReady(true);
      })
      .catch((e) => {
        if (!c.signal.aborted) setMessage(e.message);
      });
    return () => c.abort();
  }, []);
  async function create(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget,
      data = new FormData(form);
    setBusy(true);
    setMessage("");
    try {
      const r = await fetch("/api/admin/editors", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: data.get("name"),
            email: data.get("email"),
            password: data.get("password"),
          }),
        }),
        d = await r.json();
      if (!r.ok) throw new Error(d.error);
      setEditors((v) => [d.editor, ...v]);
      form.reset();
      setMessage(
        "Editor account created. Share the initial password privately. They sign in at /editor/login and complete two-factor authentication.",
      );
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Account creation failed.");
    } finally {
      setBusy(false);
    }
  }
  async function toggle(editor: Editor) {
    setBusy(true);
    try {
      const r = await fetch(`/api/admin/editors/${editor.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ is_active: !editor.is_active }),
        }),
        d = await r.json();
      if (!r.ok) throw new Error(d.error);
      setEditors((v) =>
        v.map((e) =>
          e.id === editor.id ? { ...e, is_active: !e.is_active } : e,
        ),
      );
      setMessage("Editorial access updated.");
    } catch (e) {
      setMessage(
        e instanceof Error ? e.message : "Access could not be updated.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="admin-panel editor-people">
      <div className="admin-panel-head">
        <div>
          <h2>Journal editors</h2>
          <p>
            Editors can publish their own articles. They have no access to
            clients, bookings or clinical records.
          </p>
        </div>
        <a className="admin-text-link" href="/editor">
          Open journal workspace →
        </a>
      </div>
      <form className="admin-form" onSubmit={create}>
        <div className="booking-fields">
          <div className="field">
            <label htmlFor="editor-name">Public author name</label>
            <input id="editor-name" name="name" required maxLength={120} />
          </div>
          <div className="field">
            <label htmlFor="editor-email">Login email</label>
            <input
              id="editor-email"
              name="email"
              type="email"
              required
              maxLength={254}
              autoComplete="off"
            />
          </div>
          <div className="field">
            <label htmlFor="editor-initial-password">Initial password</label>
            <input
              id="editor-initial-password"
              name="password"
              type="password"
              required
              minLength={12}
              maxLength={128}
              autoComplete="new-password"
            />
          </div>
        </div>
        <button className="btn" disabled={!ready || busy}>
          {busy ? "Please wait…" : "Create editor account"}
        </button>
      </form>
      {message && (
        <p role="status" className="admin-note">
          {message}
        </p>
      )}
      {editors.map((e) => (
        <div className="editor-people-row" key={e.id}>
          <div>
            <strong>{e.full_name}</strong>
            <p>{e.email}</p>
          </div>
          <button
            className="admin-text-link"
            disabled={busy}
            onClick={() => toggle(e)}
          >
            {e.is_active ? "Deactivate editor" : "Reactivate editor"}
          </button>
        </div>
      ))}
    </section>
  );
}
