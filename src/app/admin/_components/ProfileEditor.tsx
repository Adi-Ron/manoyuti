"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import type { Psychologist } from "@/lib/psychologists";
import {
  EXPERIENCE_OPTIONS,
  hasCompleteProfile,
} from "@/lib/psychologist-profile";

export function ProfileEditor({
  initialProfile,
  onboarding = false,
}: {
  initialProfile: Psychologist;
  onboarding?: boolean;
}) {
  const router = useRouter();
  const [profile, setProfile] = useState(initialProfile);
  const [stage, setStage] = useState(
    onboarding && hasCompleteProfile(initialProfile) ? 2 : 1,
  );
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [photo, setPhoto] = useState(
    initialProfile.photo_path ? "/api/staff/profile/photo" : "",
  );
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (onboarding && stage === 2) heading.current?.focus();
  }, [stage, onboarding]);
  async function upload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      setError("Choose a picture under 3 MB.");
      return;
    }
    setUploading(true);
    setError("");
    setMessage("");
    try {
      const body = new FormData();
      body.append("photo", file);
      const response = await fetch("/api/staff/profile/photo", {
        method: "POST",
        body,
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.error || "Your picture could not be saved.");
      setProfile((previous) => ({
        ...previous,
        photo_path: result.photo_path,
      }));
      setPhoto(result.photo_url);
      setMessage("Picture saved.");
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Could not upload this picture.",
      );
    } finally {
      setUploading(false);
      event.target.value = "";
    }
  }
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || uploading) return;
    setError("");
    setMessage("");
    if (!profile.photo_path) {
      setError("Upload your profile picture before continuing.");
      return;
    }
    const data = new FormData(event.currentTarget);
    setBusy(true);
    try {
      const response = await fetch("/api/staff/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: data.get("full_name"),
          contact_email: data.get("contact_email"),
          age: Number(data.get("age")),
          specialisation: data.get("specialisation"),
          experience_band: data.get("experience_band"),
          bio: data.get("bio"),
        }),
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.error || "Your profile could not be saved.");
      setProfile(result.profile);
      if (onboarding) setStage(2);
      else {
        setMessage("Your profile is up to date.");
        router.refresh();
      }
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Could not save your profile.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function finish(changePassword: boolean) {
    if (busy) return;
    setError("");
    setMessage("");
    if (changePassword && (password.length < 12 || password !== confirm)) {
      setError("Use at least 12 characters and enter the same password twice.");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/staff/onboarding/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(changePassword ? { password } : {}),
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.error || "Setup could not finish.");
      setPassword("");
      setConfirm("");
      router.replace("/admin/bookings");
      router.refresh();
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Could not finish setup.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="profile-editor">
      {onboarding && (
        <ol className="onboarding-steps" aria-label="Account setup">
          <li aria-current={stage === 1 ? "step" : undefined}>
            <span>1</span>Your profile
          </li>
          <li aria-current={stage === 2 ? "step" : undefined}>
            <span>2</span>Your password
          </li>
        </ol>
      )}
      {stage === 1 ? (
        <section
          className="admin-panel profile-panel"
          aria-labelledby="profile-form-title"
        >
          <div className="profile-introduction">
            <div>
              <span className="admin-eyebrow">
                {onboarding
                  ? "Let’s get to know you"
                  : "Your professional profile"}
              </span>
              <h2 id="profile-form-title">
                {onboarding ? "Make yourself at home." : "A little about you."}
              </h2>
              <p>
                Your picture, specialisation, experience and introduction help
                people choose their psychologist. Your age and email stay
                private.
              </p>
            </div>
          </div>
          <div className="profile-photo-row">
            {photo ? (
              <Image
                src={photo}
                width={96}
                height={96}
                alt="Your profile picture"
                unoptimized
                className="profile-photo"
              />
            ) : (
              <span className="profile-photo-placeholder" aria-hidden="true">
                {profile.full_name.trim()[0] || "+"}
              </span>
            )}
            <div>
              <label htmlFor="profile-picture" className="profile-photo-label">
                Profile picture
              </label>
              <input
                id="profile-picture"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={upload}
                disabled={busy || uploading}
                aria-describedby="photo-hint"
              />
              <p id="photo-hint" className="admin-hint">
                {uploading
                  ? "Saving your picture…"
                  : "JPEG, PNG or WebP · up to 3 MB"}
              </p>
            </div>
          </div>
          <form
            className="admin-form"
            onSubmit={save}
            aria-busy={busy || uploading}
            key={profile.id}
          >
            <fieldset className="profile-fields" disabled={busy || uploading}>
              <div className="field">
                <label htmlFor="profile-name">Full name</label>
                <input
                  id="profile-name"
                  name="full_name"
                  autoComplete="name"
                  required
                  maxLength={120}
                  defaultValue={profile.full_name}
                />
              </div>
              <div className="field">
                <label htmlFor="profile-email">Email address</label>
                <input
                  id="profile-email"
                  name="contact_email"
                  type="email"
                  autoComplete="email"
                  required
                  maxLength={254}
                  defaultValue={profile.contact_email || profile.email}
                />
                <small>
                  Your contact email. Your sign-in address remains{" "}
                  {profile.email}.
                </small>
              </div>
              <div className="field">
                <label htmlFor="profile-age">Age</label>
                <input
                  id="profile-age"
                  name="age"
                  type="number"
                  min={18}
                  max={100}
                  step={1}
                  required
                  defaultValue={profile.age || ""}
                />
              </div>
              <div className="field">
                <label htmlFor="profile-experience">Years of experience</label>
                <select
                  id="profile-experience"
                  name="experience_band"
                  required
                  defaultValue={profile.experience_band || ""}
                >
                  <option value="" disabled>
                    Choose your experience
                  </option>
                  {EXPERIENCE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field profile-field-full">
                <label htmlFor="profile-specialisation">Specialisation</label>
                <input
                  id="profile-specialisation"
                  name="specialisation"
                  required
                  minLength={2}
                  maxLength={160}
                  placeholder="For example, counselling psychology and trauma"
                  defaultValue={profile.specialisation || ""}
                />
              </div>
              <div className="field profile-field-full">
                <label htmlFor="profile-bio">Short bio</label>
                <textarea
                  id="profile-bio"
                  name="bio"
                  rows={5}
                  required
                  minLength={20}
                  maxLength={500}
                  defaultValue={profile.bio}
                  aria-describedby="profile-bio-hint"
                />
                <small id="profile-bio-hint">
                  20–500 characters about your approach and the people you
                  support.
                </small>
              </div>
              <div className="admin-actions profile-field-full">
                <button className="btn" type="submit">
                  {busy
                    ? "Saving…"
                    : onboarding
                      ? "Save and continue"
                      : "Save profile"}
                </button>
              </div>
            </fieldset>
          </form>
        </section>
      ) : (
        <section
          className="admin-panel profile-password-step"
          aria-labelledby="password-step-title"
        >
          <span className="admin-eyebrow">One last thing · optional</span>
          <h2 ref={heading} tabIndex={-1} id="password-step-title">
            Choose how you sign in.
          </h2>
          <p>
            Your profile is saved. You can choose a new password now, or keep
            the one you were given and change it later under Account.
          </p>
          <form
            className="admin-form"
            onSubmit={(event) => {
              event.preventDefault();
              void finish(true);
            }}
          >
            <div className="field">
              <label htmlFor="onboarding-password">New password</label>
              <input
                id="onboarding-password"
                type="password"
                autoComplete="new-password"
                minLength={12}
                maxLength={128}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
                disabled={busy}
              />
            </div>
            <div className="field">
              <label htmlFor="onboarding-confirm">Confirm new password</label>
              <input
                id="onboarding-confirm"
                type="password"
                autoComplete="new-password"
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
                required
                disabled={busy}
              />
            </div>
            <div className="profile-finish-actions">
              <button className="btn" type="submit" disabled={busy}>
                {busy ? "Finishing setup…" : "Change password and finish"}
              </button>
              <button
                type="button"
                className="admin-text-link"
                disabled={busy}
                onClick={() => finish(false)}
              >
                Keep current password and finish →
              </button>
            </div>
          </form>
          <button
            className="admin-text-link profile-back"
            type="button"
            disabled={busy}
            onClick={() => {
              setStage(1);
              setError("");
            }}
          >
            ← Back to profile
          </button>
        </section>
      )}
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
    </div>
  );
}
