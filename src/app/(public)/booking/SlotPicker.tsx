"use client";
import { useEffect, useState } from "react";
const time = new Intl.DateTimeFormat("en-IN", {
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Kolkata",
});
export function SlotPicker({
  psychologistId,
  service,
  value,
  onChange,
  excludeBooking,
}: {
  psychologistId: string;
  service: string;
  value: string;
  onChange: (slot: string) => void;
  excludeBooking?: string;
}) {
  const [date, setDate] = useState(() =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(
      new Date(Date.now() + 86400000),
    ),
  );
  const [slots, setSlots] = useState<string[]>([]),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setSlots([]);
    setMessage("");
    onChange("");
    if (!psychologistId || !service) return;
    setBusy(true);
    const query = new URLSearchParams({
      psychologist: psychologistId,
      service,
      date,
      ...(excludeBooking ? { booking: excludeBooking } : {}),
    });
    fetch(`/api/availability?${query}`, {
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error);
        setSlots(d.slots);
      })
      .catch((e) => {
        if (!controller.signal.aborted)
          setMessage(e.message || "Available times could not be loaded.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => controller.abort();
    // The parent callback is intentionally not a fetch dependency; identity may change on each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [psychologistId, service, date, excludeBooking, retry]);
  return (
    <div className="slot-picker">
      <div className="field">
        <label
          htmlFor={excludeBooking ? "change-slot-date" : "booking-slot-date"}
        >
          Choose a date · India Standard Time
        </label>
        <input
          id={excludeBooking ? "change-slot-date" : "booking-slot-date"}
          type="date"
          value={date}
          min={new Intl.DateTimeFormat("en-CA", {
            timeZone: "Asia/Kolkata",
          }).format(new Date())}
          onChange={(e) => setDate(e.target.value)}
        />
      </div>
      {busy && <p role="status">Checking available times…</p>}
      {message ? (
        <p role="status">
          {message}{" "}
          <button
            type="button"
            className="psychologist-retry"
            onClick={() => setRetry((v) => v + 1)}
          >
            Try again
          </button>
        </p>
      ) : !busy && !slots.length ? (
        <p>
          No available times on this day. Choose another date, or send your
          preferences below.
        </p>
      ) : (
        <div
          className="slot-options"
          role="group"
          aria-label="Available appointment times"
        >
          {slots.map((slot) => (
            <button
              type="button"
              key={slot}
              aria-pressed={value === slot}
              onClick={() => onChange(value === slot ? "" : slot)}
            >
              {time.format(new Date(slot))}
            </button>
          ))}
        </div>
      )}
      <p className="hint">
        A chosen time is reserved when you send your request. Your psychologist
        still needs to confirm it.
      </p>
    </div>
  );
}
