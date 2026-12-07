"use client";
import { useEffect } from "react";
export function PrivateSession() {
  useEffect(() => {
    let lastActivity = Date.now();
    let checking = false;
    const activity = () => {
      lastActivity = Date.now();
    };
    const verify = async () => {
      if (checking) return;
      if (Date.now() - lastActivity >= 1800000) {
        window.location.replace("/admin/security");
        return;
      }
      checking = true;
      try {
        const r = await fetch("/api/staff/session", { cache: "no-store" });
        const d = await r.json();
        if (!r.ok || d.mfaRequired) window.location.replace("/admin/security");
      } catch {
        /* A network outage does not grant access; the server still enforces expiration. */
      } finally {
        checking = false;
      }
    };
    for (const event of ["pointerdown", "keydown", "touchstart"])
      window.addEventListener(event, activity, { passive: true });
    const interval = window.setInterval(verify, 60000);
    return () => {
      window.clearInterval(interval);
      for (const event of ["pointerdown", "keydown", "touchstart"])
        window.removeEventListener(event, activity);
    };
  }, []);
  return null;
}
