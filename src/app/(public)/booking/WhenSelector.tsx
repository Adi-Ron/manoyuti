"use client";

import { useEffect, useMemo, useState } from "react";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const DAY_INDEX: Record<string, number> = {
  Mon: 0,
  Tue: 1,
  Wed: 2,
  Thu: 3,
  Fri: 4,
  Sat: 5,
  Sun: 6,
};
const TIMES = ["Morning", "Afternoon", "Evening"] as const;

const TIME_META: Record<
  (typeof TIMES)[number],
  { range: string; icon: React.JSX.Element }
> = {
  Morning: {
    range: "9am – 12pm",
    icon: (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="13" r="4" />
        <path d="M12 3v2M4.9 6.9l1.4 1.4M2 13h2M20 13h2M17.7 8.3l1.4-1.4M3 20h18" />
      </svg>
    ),
  },
  Afternoon: {
    range: "12pm – 5pm",
    icon: (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="4.5" />
        <path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M19.1 4.9l-1.8 1.8M6.7 17.3l-1.8 1.8" />
      </svg>
    ),
  },
  Evening: {
    range: "5pm – 8pm",
    icon: (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M20.5 14.2A8.5 8.5 0 1 1 9.8 3.5a6.8 6.8 0 0 0 10.7 10.7z" />
        <path d="M17 3v2M22 8h-2M19.8 5.2l-1.4 1.4" />
      </svg>
    ),
  },
};

const pad = (n: number) => String(n).padStart(2, "0");

function isoLocal(date: Date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function parseISO(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function addDays(date: Date, days: number) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function nextDateForDay(day: string, today: Date) {
  const current = (today.getDay() + 6) % 7;
  const distance = (DAY_INDEX[day] - current + 7) % 7;
  return addDays(today, distance);
}

function formatLongDate(value: string) {
  return parseISO(value).toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

interface WhenSelectorProps {
  days: string[];
  times: string[];
  from: string;
  minDate: string;
  whenError: boolean;
  dateError: boolean;
  onDaysChange: (days: string[]) => void;
  onTimesChange: (times: string[]) => void;
  onDateChange: (date: string) => void;
}

export function WhenSelector({
  days,
  times,
  from,
  minDate,
  whenError,
  dateError,
  onDaysChange,
  onTimesChange,
  onDateChange,
}: WhenSelectorProps) {
  const today = useMemo(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }, []);
  const todayISO = isoLocal(today);

  const [view, setView] = useState(() => {
    const base = from ? parseISO(from) : today;
    return { year: base.getFullYear(), month: base.getMonth() };
  });

  useEffect(() => {
    if (!from) return;
    const selected = parseISO(from);
    setView({ year: selected.getFullYear(), month: selected.getMonth() });
  }, [from]);

  const monthLabel = new Date(view.year, view.month, 1).toLocaleDateString(
    "en-IN",
    {
      month: "long",
      year: "numeric",
    },
  );

  const canGoBack =
    view.year > today.getFullYear() ||
    (view.year === today.getFullYear() && view.month > today.getMonth());

  const cells = useMemo(() => {
    const first = new Date(view.year, view.month, 1);
    const leading = (first.getDay() + 6) % 7;
    const total = new Date(view.year, view.month + 1, 0).getDate();
    return [
      ...Array.from({ length: leading }, () => null),
      ...Array.from({ length: total }, (_, i) => i + 1),
    ];
  }, [view]);

  const shiftMonth = (delta: number) => {
    setView((current) => {
      const next = new Date(current.year, current.month + delta, 1);
      return { year: next.getFullYear(), month: next.getMonth() };
    });
  };

  const pickQuickDate = (offset: number) => {
    onDateChange(isoLocal(addDays(today, offset)));
  };

  const selectedLabel = from
    ? formatLongDate(from)
    : "Flexible — nearest available";

  return (
    <fieldset className="step when-step" id="s-when">
      <legend>
        <h2>When suits you?</h2>
      </legend>
      <p className="hint">
        Pick every day and time that could work. We&apos;ll offer the nearest
        free slot.
      </p>

      <div className="when-block">
        <div className="when-block-head">
          <p className="group-label" id="days-label">
            Preferred days
          </p>
          <span className="when-count" aria-live="polite">
            {days.length ? `${days.length} selected` : "Choose any"}
          </span>
        </div>
        <div className="day-strip" role="group" aria-labelledby="days-label">
          {DAYS.map((day) => {
            const date = nextDateForDay(day, today);
            const dateISO = isoLocal(date);
            const checked = days.includes(day);
            return (
              <label key={day} className={`day-card${checked ? " on" : ""}`}>
                <input
                  type="checkbox"
                  name="days"
                  value={day}
                  checked={checked}
                  onChange={() =>
                    onDaysChange(
                      checked ? days.filter((d) => d !== day) : [...days, day],
                    )
                  }
                />
                <span className="day-name">{day}</span>
                <span className="day-num">{date.getDate()}</span>
                <span className="day-month">
                  {date.toLocaleDateString("en-IN", { month: "short" })}
                </span>
                {dateISO === todayISO && (
                  <span className="day-today">Today</span>
                )}
                <span className="day-check" aria-hidden="true">
                  <svg viewBox="0 0 24 24">
                    <path d="m5 12 5 5 9-10" />
                  </svg>
                </span>
              </label>
            );
          })}
        </div>
      </div>

      <div className="when-block">
        <p className="group-label" id="times-label">
          Time of day
        </p>
        <div className="time-cards" role="group" aria-labelledby="times-label">
          {TIMES.map((time) => {
            const checked = times.includes(time);
            return (
              <label key={time} className={`time-card${checked ? " on" : ""}`}>
                <input
                  type="checkbox"
                  name="times"
                  value={time}
                  checked={checked}
                  onChange={() =>
                    onTimesChange(
                      checked
                        ? times.filter((t) => t !== time)
                        : [...times, time],
                    )
                  }
                />
                <span className="time-icon">{TIME_META[time].icon}</span>
                <span className="time-copy">
                  <b>{time}</b>
                  <span>{TIME_META[time].range}</span>
                </span>
                <span className="time-check" aria-hidden="true">
                  <svg viewBox="0 0 24 24">
                    <path d="m5 12 5 5 9-10" />
                  </svg>
                </span>
              </label>
            );
          })}
        </div>
      </div>

      <div className="date-section">
        <div className="when-block-head">
          <p className="group-label">
            Earliest date <span className="opt-l">(optional)</span>
          </p>
          <div
            className="date-quick"
            role="group"
            aria-label="Quick date options"
          >
            <button type="button" onClick={() => pickQuickDate(3)}>
              In a few days
            </button>
            <button type="button" onClick={() => pickQuickDate(7)}>
              Next week
            </button>
            {from && (
              <button
                type="button"
                className="clear"
                onClick={() => onDateChange("")}
              >
                Clear
              </button>
            )}
          </div>
        </div>

        <div className="calendar-layout">
          <div className="calendar-card">
            <div className="calendar-head">
              <button
                type="button"
                className="calendar-nav"
                onClick={() => shiftMonth(-1)}
                disabled={!canGoBack}
                aria-label="Previous month"
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="m14 6-6 6 6 6" />
                </svg>
              </button>
              <strong className="calendar-month" aria-live="polite">
                {monthLabel}
              </strong>
              <button
                type="button"
                className="calendar-nav"
                onClick={() => shiftMonth(1)}
                aria-label="Next month"
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="m10 6 6 6-6 6" />
                </svg>
              </button>
            </div>
            <div className="calendar-weekdays" aria-hidden="true">
              {DAYS.map((day) => (
                <span key={day}>{day.slice(0, 1)}</span>
              ))}
            </div>
            <div
              className="calendar-grid"
              role="grid"
              aria-label="Choose earliest date"
            >
              {cells.map((day, index) => {
                if (day === null)
                  return (
                    <span
                      key={`empty-${index}`}
                      className="calendar-empty"
                      aria-hidden="true"
                    />
                  );
                const dateISO = `${view.year}-${pad(view.month + 1)}-${pad(day)}`;
                const isBefore = dateISO < minDate;
                const isToday = dateISO === todayISO;
                const isSelected = dateISO === from;
                return (
                  <button
                    key={dateISO}
                    type="button"
                    className={`calendar-day${isToday ? " today" : ""}${isSelected ? " selected" : ""}`}
                    disabled={isBefore}
                    aria-pressed={isSelected}
                    aria-label={`${day} ${monthLabel}${isToday ? ", today" : ""}`}
                    onClick={() => onDateChange(dateISO)}
                  >
                    {day}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="calendar-side">
            <div className="calendar-selected">
              <span className="calendar-selected-label">Earliest date</span>
              <strong>{selectedLabel}</strong>
              {from && (
                <button type="button" onClick={() => onDateChange("")}>
                  Clear date
                </button>
              )}
            </div>
            <p className="hint">
              Leave this open if you&apos;re flexible. We&apos;ll suggest the
              soonest slot that fits your chosen days and times.
            </p>
            <div className="calendar-legend">
              <span>
                <i className="legend-today" /> Today
              </span>
              <span>
                <i className="legend-selected" /> Selected
              </span>
            </div>
          </div>
        </div>
      </div>

      <p className="err" id="e-when" hidden={!whenError}>
        Pick at least one day and one time of day.
      </p>
      <p className="err" id="e-date" hidden={!dateError}>
        Choose today or a later date.
      </p>
    </fieldset>
  );
}
