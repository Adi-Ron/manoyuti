"use client";
import { useEffect, useState } from "react";
import type { Availability, WorkingWindow } from "@/lib/availability";
const DAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];
export function AvailabilityEditor() {
  const [excludedDates, setExcludedDates] = useState("");
  const [settings, setSettings] = useState<Availability>({
    published: false,
    windows: [],
    notice_hours: 12,
    horizon_days: 30,
    buffer_minutes: 10,
    excluded_dates: [],
  });
  const [busy, setBusy] = useState(true),
    [message, setMessage] = useState(""),
    [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let active = true;
    fetch("/api/staff/availability", { cache: "no-store" })
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error);
        if (active) {
          if (d.availability) {
            setSettings(d.availability);
            setExcludedDates(d.availability.excluded_dates.join(", "));
          }
          setLoaded(true);
        }
      })
      .catch(() => {
        if (active)
          setMessage(
            "Working hours could not be loaded. Refresh to try again.",
          );
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, []);
  function changeWindow(index: number, update: Partial<WorkingWindow>) {
    setSettings((s) => ({
      ...s,
      windows: s.windows.map((w, i) => (i === index ? { ...w, ...update } : w)),
    }));
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const r = await fetch("/api/staff/availability", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...settings,
          excluded_dates: excludedDates
            .split(",")
            .map((date) => date.trim())
            .filter(Boolean),
        }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      setMessage(
        "Working hours saved. Existing appointments keep their agreed times.",
      );
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      className="admin-panel admin-form availability-editor"
      onSubmit={save}
    >
      <h2>Your weekly hours · IST</h2>
      <p>
        Add one or more windows for each day. Allow time between sessions to
        pause and prepare.
      </p>
      {settings.windows.map((w, i) => (
        <div className="working-window" key={i}>
          <label>
            Day
            <select
              value={w.day}
              onChange={(e) => changeWindow(i, { day: Number(e.target.value) })}
            >
              {DAYS.map((d, j) => (
                <option key={d} value={j}>
                  {d}
                </option>
              ))}
            </select>
          </label>
          <label>
            From
            <input
              type="time"
              step={900}
              required
              value={w.start}
              onChange={(e) => changeWindow(i, { start: e.target.value })}
            />
          </label>
          <label>
            Until
            <input
              type="time"
              step={900}
              required
              value={w.end}
              onChange={(e) => changeWindow(i, { end: e.target.value })}
            />
          </label>
          <button
            type="button"
            className="admin-text-link"
            aria-label={`Remove ${DAYS[w.day]} window ${i + 1}`}
            onClick={() =>
              setSettings((s) => ({
                ...s,
                windows: s.windows.filter((_, j) => j !== i),
              }))
            }
          >
            Remove
          </button>
        </div>
      ))}
      <button
        type="button"
        className="admin-text-link"
        disabled={busy || !loaded || settings.windows.length >= 21}
        onClick={() =>
          setSettings((s) => ({
            ...s,
            windows: [...s.windows, { day: 0, start: "09:00", end: "17:00" }],
          }))
        }
      >
        + Add working hours
      </button>
      <div className="availability-settings">
        {[
          ["notice_hours", "Minimum notice (hours)", 1, 168],
          ["horizon_days", "Offer dates ahead (days)", 1, 90],
          ["buffer_minutes", "Break between sessions (minutes)", 0, 60],
        ].map(([key, label, min, max]) => (
          <label key={key}>
            {label}
            <input
              type="number"
              min={Number(min)}
              max={Number(max)}
              required
              value={settings[key as "notice_hours"]}
              onChange={(e) =>
                setSettings((s) => ({ ...s, [key]: Number(e.target.value) }))
              }
            />
          </label>
        ))}
      </div>
      <label>
        Unavailable dates, separated by commas
        <textarea
          placeholder="2026-12-25, 2027-01-01"
          value={excludedDates}
          onChange={(e) => setExcludedDates(e.target.value)}
        />
      </label>
      <label className="privacy-checkbox">
        <input
          type="checkbox"
          checked={settings.published}
          onChange={(e) =>
            setSettings((s) => ({ ...s, published: e.target.checked }))
          }
        />
        Let clients choose from my available times
      </label>
      <p className="admin-hint">
        Connect your own Google Calendar first. Only available times are shared
        publicly; personal event details stay private.
      </p>
      <button className="btn" disabled={busy || !loaded}>
        {busy ? "Please wait…" : "Save working hours"}
      </button>
      {message && <p role="status">{message}</p>}
    </form>
  );
}
