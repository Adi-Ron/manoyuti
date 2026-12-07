"use client";
import { useEffect, useState } from "react";
import Image from "next/image";
type Profile = {
  full_name: string;
  bio: string;
  qualifications: string;
  public_url: string;
  public_slug: string;
  photo_asset_id: string | null;
};
export function AuthorProfileForm() {
  const [profile, setProfile] = useState<Profile | null>(null),
    [busy, setBusy] = useState(true),
    [message, setMessage] = useState(""),
    [isAdmin, setAdmin] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    fetch("/api/editor/profile", { cache: "no-store", signal: c.signal })
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error);
        setProfile(d.profile);
        setAdmin(d.isAdmin);
      })
      .catch((e) => {
        if (!c.signal.aborted) setMessage(e.message);
      })
      .finally(() => {
        if (!c.signal.aborted) setBusy(false);
      });
    return () => c.abort();
  }, []);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const r = await fetch("/api/editor/profile", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(profile),
        }),
        d = await r.json();
      if (!r.ok) throw new Error(d.error);
      setProfile(d.profile);
      setMessage(
        "Public profile saved. Refresh the author credit in your drafts before publishing.",
      );
    } catch (e) {
      setMessage(
        e instanceof Error ? e.message : "Your profile could not be saved.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function photo(file: File) {
    setBusy(true);
    try {
      const f = new FormData();
      f.set("file", file);
      const r = await fetch("/api/editor/media", { method: "POST", body: f }),
        d = await r.json();
      if (!r.ok) throw new Error(d.error);
      setProfile((p) => (p ? { ...p, photo_asset_id: d.id } : p));
      setMessage("Photo uploaded. Save your profile to keep this change.");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="editor-panel editor-profile-panel">
      {isAdmin && !profile ? (
        <p>
          Administrators can manage article author credits directly. To publish
          under a dedicated author profile, create an editor account under
          People.
        </p>
      ) : profile ? (
        <form onSubmit={save}>
          <fieldset disabled={busy}>
            <legend className="sr-only">Public author details</legend>
            {[
              ["full_name", "Public name", 120],
              ["qualifications", "Professional role / qualifications", 200],
              ["bio", "Short author bio", 1000],
              ["public_url", "Professional profile URL (optional)", 2000],
            ].map(([key, label, max]) => (
              <div className="editor-field" key={key}>
                <label htmlFor={`author-${key}`}>{label}</label>
                {key === "bio" ? (
                  <textarea
                    id={`author-${key}`}
                    rows={5}
                    maxLength={Number(max)}
                    value={profile[key as keyof Profile] || ""}
                    onChange={(e) =>
                      setProfile((p) =>
                        p ? { ...p, [key]: e.target.value } : p,
                      )
                    }
                  />
                ) : (
                  <input
                    id={`author-${key}`}
                    type={key === "public_url" ? "url" : "text"}
                    maxLength={Number(max)}
                    required={key === "full_name"}
                    value={profile[key as keyof Profile] || ""}
                    onChange={(e) =>
                      setProfile((p) =>
                        p ? { ...p, [key]: e.target.value } : p,
                      )
                    }
                  />
                )}
              </div>
            ))}
            <p className="editor-footnote">
              Only enter qualifications you hold. Your login email stays
              private.
            </p>
            <div className="editor-field">
              <label htmlFor="author-photo">Author photograph</label>
              {profile.photo_asset_id && (
                <Image
                  unoptimized
                  src={`/api/journal/media/${profile.photo_asset_id}?preview=1`}
                  alt="Your author photograph"
                  width={100}
                  height={100}
                />
              )}
              <input
                id="author-photo"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) photo(f);
                  e.target.value = "";
                }}
              />
            </div>
            <button className="btn">
              {busy ? "Saving…" : "Save public profile"}
            </button>
            <p className="editor-footnote">
              Published articles keep their published author credit until you
              republish them. Your public author page uses the latest published
              credit.
            </p>
          </fieldset>
        </form>
      ) : busy ? (
        <p role="status">Loading your profile…</p>
      ) : null}
      {message && <p role="status">{message}</p>}
    </section>
  );
}
