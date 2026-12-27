"use client";

import {
  money,
  PLAN_OPTIONS,
  quoteCarePlan,
  supportsCarePlan,
  type PlanSelection,
} from "@/lib/care-plans";

export function CarePlanSelector({
  service,
  value,
  onChange,
  available,
  checking,
  children,
}: {
  children: React.ReactNode;
  service: string;
  value: PlanSelection;
  onChange: (value: PlanSelection) => void;
  available: boolean;
  checking: boolean;
}) {
  const eligible = supportsCarePlan(service);
  const quote = eligible ? quoteCarePlan(service, value) : null;
  return (
    <fieldset className="step plan-step" id="s-plan">
      <legend>
        <h2>How would you like to book?</h2>
      </legend>
      <div className="booking-modes" role="group" aria-label="Booking type">
        <button
          type="button"
          aria-pressed={value.code === "single"}
          onClick={() => onChange({ code: "single" })}
        >
          <strong>One session</strong>
          <small>Book one appointment</small>
        </button>
        <button
          type="button"
          aria-pressed={value.code !== "single"}
          disabled={!eligible}
          onClick={() => {
            if (value.code === "single") onChange({ code: "month" });
          }}
        >
          <strong>A care plan</strong>
          <small>1, 3, 6 months or custom</small>
        </button>
      </div>
      {children}
      {!eligible && (
        <p className="plan-unavailable">
          This service starts with a single session.
        </p>
      )}
      {eligible && value.code !== "single" && (
        <>
          {!checking && !available && (
            <p className="plan-setup-note">
              Online bundle requests are currently unavailable. Choose a plan
              below to request it by email.
            </p>
          )}
          <div className="plan-cards">
            {PLAN_OPTIONS.map((option) => {
              const plan = quoteCarePlan(service, { code: option.code })!;
              return (
                <label
                  key={option.code}
                  className={`plan-card ${value.code === option.code ? "is-selected" : ""}`}
                >
                  <input
                    type="radio"
                    name="care-plan"
                    value={option.code}
                    checked={value.code === option.code}
                    onChange={() => onChange({ code: option.code })}
                  />
                  <span className="plan-card-top">
                    <strong>{option.label}</strong>
                    <span className="plan-radio-mark" aria-hidden="true" />
                  </span>
                  <span>{plan.sessions} sessions</span>
                  <b>{money(plan.total)}</b>
                  <small>{money(plan.unit_price)} per session</small>
                </label>
              );
            })}
          </div>
          <label
            className={`plan-custom-option ${value.code === "custom" ? "is-selected" : ""}`}
          >
            <input
              type="radio"
              name="care-plan"
              value="custom"
              checked={value.code === "custom"}
              onChange={() =>
                onChange({ code: "custom", months: 2, sessions_per_month: 4 })
              }
            />
            <span>
              <strong>Custom bundle</strong>
              <small>Choose your duration and sessions per month.</small>
            </span>
            <span aria-hidden="true">
              {value.code === "custom" ? "−" : "+"}
            </span>
          </label>
          {value.code === "custom" && (
            <div className="plan-custom-fields">
              <div>
                <label htmlFor="plan-months">Duration</label>
                <select
                  id="plan-months"
                  value={value.months}
                  onChange={(event) =>
                    onChange({ ...value, months: Number(event.target.value) })
                  }
                >
                  {Array.from({ length: 12 }, (_, index) => (
                    <option key={index + 1} value={index + 1}>
                      {index + 1} {index === 0 ? "month" : "months"}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="plan-frequency">Sessions per month</label>
                <select
                  id="plan-frequency"
                  value={value.sessions_per_month}
                  onChange={(event) =>
                    onChange({
                      ...value,
                      sessions_per_month: Number(event.target.value),
                    })
                  }
                >
                  {Array.from({ length: 8 }, (_, index) => (
                    <option key={index + 1} value={index + 1}>
                      {index + 1} {index === 0 ? "session" : "sessions"}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
          {quote && (
            <div className="plan-quote" role="status">
              <span>
                {quote.sessions} sessions over {quote.months}{" "}
                {quote.months === 1 ? "month" : "months"}
              </span>
              <strong>{money(quote.total)}</strong>
              <small>
                Provisional total · {money(quote.unit_price)} per session
              </small>
            </div>
          )}
          <p className="plan-fineprint">
            Prices are provisional and confirmed with your therapist. No payment
            is taken here. The date you choose is for your first session; the
            rest of your schedule is agreed together.
          </p>
          {!checking && !available && quote && (
            <a
              className="plan-email"
              href={`mailto:ishatiwari1706@gmail.com?subject=${encodeURIComponent("Care plan enquiry")}&body=${encodeURIComponent(`Hello Manoyuti, I would like to discuss the ${service} care plan for ${quote.sessions} sessions over ${quote.months} month(s), quoted at ${money(quote.total)}. Please let me know the next steps.`)}`}
            >
              Request this bundle by email ↗
            </a>
          )}
        </>
      )}
    </fieldset>
  );
}
