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
}: {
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
        <h2>Find your pace.</h2>
      </legend>
      <p className="plan-intro">
        Start with one session, or explore a little continuity. Your therapist
        will help you agree on a plan that fits.
      </p>
      {!eligible ? (
        <p className="plan-unavailable">
          {service
            ? "This service starts with a single session. We can discuss ongoing support together."
            : "Choose your service above to explore care plans."}
        </p>
      ) : (
        <>
          <label
            className={`plan-single ${value.code === "single" ? "is-selected" : ""}`}
          >
            <input
              type="radio"
              name="care-plan"
              value="single"
              checked={value.code === "single"}
              onChange={() => onChange({ code: "single" })}
            />
            <span>
              <strong>One session to begin</strong>
              <small>Take the first step, then decide together.</small>
            </span>
            <span className="plan-radio-mark" aria-hidden="true" />
          </label>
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
              <strong>Make it your own</strong>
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
          {!checking && !available && (
            <p className="plan-setup-note" role="status">
              Care plans are being prepared. You can explore the quotes now or
              request a single session.
            </p>
          )}
        </>
      )}
    </fieldset>
  );
}
