"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export function LoginForm({ journal = false }: { journal?: boolean }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const configured = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading || !configured) return;
    setError("");
    setLoading(true);

    try {
      const supabase = createClient();
      const login = await fetch("/api/staff/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      if (!login.ok) {
        setError(
          "Sign-in failed or too many attempts. Check your details and try again later.",
        );
        return;
      }
      const access = await fetch("/api/staff/session", { cache: "no-store" });
      if (!access.ok) {
        await supabase.auth.signOut();
        setError(
          "This account does not have an active practice workspace. Please contact the administrator.",
        );
        return;
      }
      const session = await access.json();
      router.replace(
        session.mfaRequired
          ? "/admin/security"
          : session.onboardingComplete === false
            ? "/admin/onboarding"
            : session.destination || "/admin",
      );
      router.refresh();
    } catch {
      setError("We could not connect. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="admin-login">
      <div className="admin-login-card">
        <Link href="/" className="brand" aria-label="Manoyuti, home">
          <span className="mk" aria-hidden="true">
            <span></span>
          </span>
          <span>
            <b>Manoyuti</b>
            <small>Psychology & care</small>
          </span>
        </Link>

        <span className="admin-eyebrow">
          {journal ? "The journal workspace" : "Your practice workspace"}
        </span>
        <h1>Welcome back.</h1>
        <p>
          {journal
            ? "Sign in to write, preview and publish thoughtful articles."
            : "For the practice team and psychologists. Sign in to manage your session requests."}
        </p>

        {!configured && (
          <div className="admin-note" role="status">
            Sign-in will be available once the database connection is
            configured.
          </div>
        )}

        {error && (
          <div className="admin-error" role="alert">
            {error}
          </div>
        )}

        <form
          className="admin-form"
          onSubmit={handleSubmit}
          aria-busy={loading}
        >
          <div className="field">
            <label htmlFor="admin-email">Email</label>
            <input
              id="admin-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="admin-password">Password</label>
            <div className="admin-password-input">
              <input
                id="admin-password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type="button"
                className="admin-password-toggle"
                aria-controls="admin-password"
                aria-pressed={showPassword}
                onClick={() => setShowPassword((prev) => !prev)}
              >
                {showPassword ? "Hide" : "Show"}
              </button>
            </div>
          </div>
          <button
            className="btn"
            type="submit"
            disabled={loading || !configured}
          >
            {loading ? "Signing in…" : "Sign in"}
          </button>
        </form>

        <p className="admin-login-foot">
          <Link href="/">Back to site</Link>
        </p>
      </div>
    </div>
  );
}
