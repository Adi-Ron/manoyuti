"use client";
import { useState } from "react";
export function ClinicalNotes({ id }: { id: string }) {
  const [opened, setOpened] = useState(false),
    [note, setNote] = useState(""),
    [requestNote, setRequestNote] = useState(""),
    [files, setFiles] = useState<Array<{ id: string; name: string }>>([]),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  async function load() {
    setBusy(true);
    setMessage("");
    try {
      const r = await fetch(`/api/staff/clinical/${id}`, { cache: "no-store" }),
        d = await r.json();
      if (!r.ok) throw new Error(d.error);
      setNote(d.note);
      setRequestNote(d.requestNote);
      setFiles(d.files);
      setOpened(true);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Record unavailable.");
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    setBusy(true);
    setMessage("");
    try {
      const r = await fetch(`/api/staff/clinical/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      setMessage("Confidential note saved.");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }
  async function upload(file: File) {
    setBusy(true);
    try {
      const data = new FormData();
      data.set("file", file);
      const r = await fetch(`/api/staff/clinical/${id}/files`, {
        method: "POST",
        body: data,
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      await load();
      setMessage("Private file saved.");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="clinical-notes">
      <h3>Confidential care notes</h3>
      <p className="admin-hint">
        Only the assigned psychologist can open these notes and files. They are
        excluded from emails and calendars.
      </p>
      {!opened ? (
        <button
          className="admin-text-link"
          type="button"
          disabled={busy}
          onClick={load}
        >
          Open confidential record
        </button>
      ) : (
        <>
          {requestNote && (
            <blockquote>
              <strong>Client’s booking note</strong>
              <p>{requestNote}</p>
            </blockquote>
          )}
          <label htmlFor={`clinical-${id}`}>Session notes</label>
          <textarea
            id={`clinical-${id}`}
            maxLength={20000}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={6}
          />
          <button className="btn" type="button" disabled={busy} onClick={save}>
            Save confidential note
          </button>
          <label htmlFor={`file-${id}`}>
            Add private document (PDF or image, up to 4 MB)
          </label>
          <input
            id={`file-${id}`}
            type="file"
            accept="application/pdf,image/jpeg,image/png,image/webp"
            disabled={busy}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) upload(file);
              e.target.value = "";
            }}
          />
          {files.map((f) => (
            <p key={f.id}>
              <a href={`/api/staff/clinical/${id}/files/${f.id}`}>
                {f.name} · Download
              </a>
            </p>
          ))}
          <button
            className="admin-text-link"
            type="button"
            onClick={() => {
              setOpened(false);
              setNote("");
              setRequestNote("");
              setFiles([]);
            }}
          >
            Close confidential record
          </button>
        </>
      )}
      {message && <p role="status">{message}</p>}
    </section>
  );
}
