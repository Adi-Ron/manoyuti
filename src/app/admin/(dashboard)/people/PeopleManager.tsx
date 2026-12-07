"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import type { Psychologist } from "@/lib/psychologists";

export function PeopleManager({
  initialPeople,
  ready,
}: {
  initialPeople: Psychologist[];
  ready: boolean;
}) {
  const [people, setPeople] = useState(initialPeople);
  const [editing, setEditing] = useState<Psychologist | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const formRef = useRef<HTMLFormElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  function edit(person: Psychologist | null) {
    setEditing(person);
    setError("");
    setMessage("");
    requestAnimationFrame(() => {
      nameRef.current?.focus();
      formRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
    });
  }
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !ready) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch(
        editing ? `/api/admin/people/${editing.id}` : "/api/admin/people",
        {
          method: editing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            full_name: data.get("full_name"),
            bio: data.get("bio"),
            ...(editing
              ? { is_active: data.get("is_active") === "on" }
              : { email: data.get("email"), password: data.get("password") }),
          }),
        },
      );
      const result = await response.json();
      if (!response.ok)
        throw new Error(
          result.error || "Could not save this psychologist. Please try again.",
        );
      setPeople((previous) =>
        editing
          ? previous.map((person) =>
              person.id === editing.id ? result.person : person,
            )
          : [result.person, ...previous],
      );
      setMessage(
        editing
          ? "Changes saved."
          : `${result.person.full_name}’s account is ready. Share their email and initial password privately. They can sign in at /admin/login and change their password under Account.`,
      );
      setEditing(null);
      form.reset();
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Could not connect. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      {!ready && (
        <p className="admin-note" role="alert">
          People management needs a database update or a restored connection.
          Account creation is paused so no incomplete accounts are created.
        </p>
      )}
      <div className="people-layout">
        <section
          className="admin-panel people-directory"
          aria-labelledby="people-title"
        >
          <div className="admin-panel-head">
            <div>
              <h2 id="people-title">Your psychologists</h2>
              <p>
                {people.filter((person) => person.is_active).length} available
                for bookings · {people.length} total
              </p>
            </div>
          </div>
          {people.length === 0 ? (
            <div className="people-empty">
              <span className="people-avatar" aria-hidden="true">
                +
              </span>
              <h3>Welcome your first psychologist.</h3>
              <p>
                Create an account using the form. Their name will appear on the
                booking page, and requests will arrive in their own workspace.
              </p>
            </div>
          ) : (
            <ul className="people-list">
              {people.map((person) => (
                <li key={person.id}>
                  <div className="people-avatar" aria-hidden="true">
                    {person.full_name
                      .split(/\s+/)
                      .slice(0, 2)
                      .map((part) => part[0])
                      .join("")}
                  </div>
                  <div className="people-person">
                    <h3>{person.full_name}</h3>
                    <p>{person.email}</p>
                    {person.bio && <p className="people-bio">{person.bio}</p>}
                    <span
                      className={`admin-badge ${person.is_active ? "confirmed" : "cancelled"}`}
                    >
                      {person.is_active ? "Available for bookings" : "Inactive"}
                    </span>
                  </div>
                  <button
                    className="admin-text-link"
                    type="button"
                    onClick={() => edit(person)}
                    disabled={busy}
                    aria-label={`Edit ${person.full_name}`}
                  >
                    Edit
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="people-footnote">
            Each psychologist sees only their own bookings. You can see every
            request in <Link href="/admin/bookings">Bookings</Link>.
          </p>
        </section>
        <section
          className="admin-panel people-editor"
          aria-labelledby="people-form-title"
        >
          <span className="admin-eyebrow">
            {editing ? "Account details" : "A new member of your practice"}
          </span>
          <h2 id="people-form-title">
            {editing ? "Edit psychologist" : "Add a psychologist"}
          </h2>
          <p className="admin-hint">
            {editing
              ? "Their login email stays the same. Inactive psychologists cannot sign in or receive new bookings."
              : "Create their login, then share the details with them privately."}
          </p>
          <form
            ref={formRef}
            key={editing?.id || "new"}
            className="admin-form"
            onSubmit={save}
            aria-busy={busy}
          >
            <fieldset disabled={busy || !ready} className="people-fields">
              <div className="field">
                <label htmlFor="person-name">Full name</label>
                <input
                  ref={nameRef}
                  id="person-name"
                  name="full_name"
                  required
                  maxLength={120}
                  defaultValue={editing?.full_name || ""}
                  autoComplete="off"
                />
              </div>
              {!editing && (
                <>
                  <div className="field">
                    <label htmlFor="person-email">Login email</label>
                    <input
                      id="person-email"
                      name="email"
                      type="email"
                      required
                      maxLength={254}
                      autoComplete="off"
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="person-password">Initial password</label>
                    <input
                      id="person-password"
                      name="password"
                      type="password"
                      required
                      minLength={12}
                      maxLength={128}
                      autoComplete="new-password"
                      aria-describedby="person-password-hint"
                    />
                    <small id="person-password-hint">
                      At least 12 characters. They can change it after signing
                      in.
                    </small>
                  </div>
                </>
              )}
              {editing && (
                <p className="admin-hint">Login email: {editing.email}</p>
              )}
              <div className="field">
                <label htmlFor="person-bio">
                  Short introduction <span>(optional)</span>
                </label>
                <textarea
                  id="person-bio"
                  name="bio"
                  rows={3}
                  maxLength={500}
                  defaultValue={editing?.bio || ""}
                  aria-describedby="person-public-hint"
                />
                <small id="person-public-hint">
                  The name and introduction appear on the public booking page.
                  Email and password stay private.
                </small>
              </div>
              {editing && (
                <label className="people-active">
                  <input
                    name="is_active"
                    type="checkbox"
                    defaultChecked={editing.is_active}
                  />
                  <span>Active account and available for new bookings</span>
                </label>
              )}
              <div className="admin-actions">
                <button className="btn" type="submit">
                  {busy
                    ? "Saving…"
                    : editing
                      ? "Save changes"
                      : "Create account"}
                </button>
                {editing && (
                  <button
                    type="button"
                    className="admin-text-link"
                    onClick={() => edit(null)}
                  >
                    Cancel
                  </button>
                )}
              </div>
            </fieldset>
            {error && (
              <p className="admin-error" role="alert">
                {error}
              </p>
            )}
            {message && (
              <p className="admin-success" role="status">
                {message}
              </p>
            )}
          </form>
        </section>
      </div>
    </>
  );
}
