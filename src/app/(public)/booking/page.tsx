"use client";

import { useState, useEffect, useRef, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { WhenSelector } from "./WhenSelector";
import { PsychologistSelector } from "./PsychologistSelector";
import { SlotPicker } from "./SlotPicker";
import { CarePlanSelector } from "./CarePlanSelector";
import {
  money,
  planLabel,
  quoteCarePlan,
  supportsCarePlan,
  type PlanSelection,
} from "@/lib/care-plans";
import "@/styles/booking-receipt.css";
import "@/styles/booking-calendar.css";
import "@/styles/confidential-scheduling.css";
import "@/styles/booking-plans.css";
import "@/styles/guided-booking.css";

const STEPS = ["Your plan", "Appointment", "Your details"] as const;
type RepeatDetails = {
  name: string;
  email: string;
  phone: string | null;
  service_type: string;
  format: string;
  psychologist_id: string | null;
  psychologist_name: string | null;
  bundle: { remaining: number; unit_price: number; available: boolean } | null;
};

const SERVICES = [
  {
    value: "individual",
    name: "Individual therapy",
    len: "50 minutes",
    fee: "₹1,500",
  },
  {
    value: "couples",
    name: "Couples therapy",
    len: "60–75 minutes",
    fee: "₹3,000",
  },
  {
    value: "assessment",
    name: "Psychological assessment",
    len: "With written report",
    fee: "₹999",
  },
  {
    value: "fertility",
    name: "Fertility counselling",
    len: "60 minutes",
    fee: "₹2,000",
  },
  {
    value: "unsure",
    name: "I'm not sure yet",
    len: "A first session",
    fee: "Discussed first",
  },
];

const plain = (s: string) => s.replace(/\[|\]/g, "");

export default function BookingPage() {
  return (
    <Suspense
      fallback={
        <div className="wrap" style={{ padding: "160px 0" }}>
          <p className="mut">Loading booking form…</p>
        </div>
      }
    >
      <BookingEntry />
    </Suspense>
  );
}

function BookingEntry() {
  const params = useSearchParams();
  const repeatId = params.get("repeat");
  const bundle = params.get("bundle") === "1";
  return (
    <BookingForm
      key={JSON.stringify([repeatId, bundle, params.get("service")])}
      repeatId={repeatId}
      wantsBundleVisit={bundle}
      requestedService={params.get("service")}
    />
  );
}

function BookingForm({
  repeatId,
  wantsBundleVisit,
  requestedService,
}: {
  repeatId: string | null;
  wantsBundleVisit: boolean;
  requestedService: string | null;
}) {
  const [repeat, setRepeat] = useState<RepeatDetails | null>(null);
  const [repeatError, setRepeatError] = useState("");
  const [step, setStep] = useState(0);
  const stepRef = useRef<HTMLHeadingElement>(null);
  const previousStep = useRef(0);
  const [slotRevision, setSlotRevision] = useState(0);
  const bundleVisit = wantsBundleVisit && !!repeat?.bundle?.available;

  useEffect(() => {
    if (step !== previousStep.current) {
      previousStep.current = step;
      stepRef.current?.focus({ preventScroll: true });
      stepRef.current?.scrollIntoView({ block: "start", behavior: "instant" });
    }
  }, [step]);
  const [formData, setFormData] = useState({
    psychologist_id: "",
    slot: "",
    calendar_consent: false,
    service: SERVICES.some((service) => service.value === requestedService)
      ? requestedService!
      : "individual",
    format: "",
    days: [] as string[],
    times: [] as string[],
    from: "",
    name: "",
    email: "",
    phone: "",
    first: "This would be my first session",
    note: "",
    consent: false,
  });
  const [errors, setErrors] = useState<Record<string, boolean>>({});
  const [psychologistName, setPsychologistName] = useState("Practice team");
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [notificationPending, setNotificationPending] = useState(false);
  const [statusUrl, setStatusUrl] = useState("");
  const [submitError, setSubmitError] = useState("");
  const [requestId] = useState(() =>
    typeof globalThis.crypto?.randomUUID === "function"
      ? crypto.randomUUID()
      : "",
  );
  const confirmationRef = useRef<HTMLDivElement>(null);
  const [minDate, setMinDate] = useState("");
  const [planSelection, setPlanSelection] = useState<PlanSelection>({
    code: "single",
  });
  const [plansAvailable, setPlansAvailable] = useState(false);
  const [checkingPlans, setCheckingPlans] = useState(true);
  const effectivePlan = supportsCarePlan(formData.service)
    ? planSelection
    : { code: "single" as const };
  const carePlan = quoteCarePlan(formData.service, effectivePlan);

  useEffect(() => {
    if (!repeatId) return;
    const controller = new AbortController();
    async function loadRepeat() {
      try {
        if (!/^[a-f0-9-]{36}$/i.test(repeatId!))
          throw new Error("This booking link is invalid.");
        const response = await fetch(
          `/api/booking/${encodeURIComponent(repeatId!)}/repeat`,
          {
            cache: "no-store",
            signal: controller.signal,
          },
        );
        if (!response.ok)
          throw new Error(
            "Open your private booking page and verify your email to book again.",
          );
        const details: RepeatDetails = await response.json();
        if (
          wantsBundleVisit &&
          (!details.bundle?.available || details.bundle.remaining < 1)
        ) {
          throw new Error(
            "This bundle has no sessions available to request. Check its timeline for details.",
          );
        }
        if (controller.signal.aborted) return;
        setRepeat(details);
        setFormData((prev) => ({
          ...prev,
          name: details.name,
          email: details.email,
          phone: details.phone || "",
          service: details.service_type,
          format: details.format,
          psychologist_id: details.psychologist_id || "",
          first: "I'm a returning client",
          slot: "",
          consent: false,
          calendar_consent: false,
        }));
        setPsychologistName(details.psychologist_name || "Practice team");
        setStep(1);
      } catch (error) {
        if (!controller.signal.aborted)
          setRepeatError(
            error instanceof Error
              ? error.message
              : "Your previous booking could not be loaded.",
          );
      }
    }
    setRepeat(null);
    setRepeatError("");
    void loadRepeat();
    return () => controller.abort();
  }, [repeatId, wantsBundleVisit]);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/booking/options", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((result) => {
        if (!controller.signal.aborted)
          setPlansAvailable(result?.care_plans_available === true);
      })
      .catch(() => {})
      .finally(() => {
        if (!controller.signal.aborted) setCheckingPlans(false);
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const now = new Date();
    now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
    setMinDate(now.toISOString().slice(0, 10));
  }, []);

  useEffect(() => {
    if (!sent) return;
    confirmationRef.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [sent]);

  const toggleArray = (arr: string[], value: string) =>
    arr.includes(value) ? arr.filter((v) => v !== value) : [...arr, value];

  const clearWhenErrors = () =>
    setErrors((prev) => ({ ...prev, when: false, from: false }));

  const handleChange = (
    e: React.ChangeEvent<
      HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
    >,
  ) => {
    const { name, value, type } = e.target;
    if (name === "service" && !supportsCarePlan(value))
      setPlanSelection({ code: "single" });
    if (type === "checkbox") {
      const checked = (e.target as HTMLInputElement).checked;
      if (name === "consent") {
        setFormData((prev) => ({ ...prev, consent: checked }));
      } else {
        setFormData((prev) => ({
          ...prev,
          [name]: toggleArray(prev[name as "days" | "times"], value),
        }));
      }
    } else {
      setFormData((prev) => ({
        ...prev,
        [name]: value,
        ...(name === "service" ? { slot: "" } : {}),
      }));
    }
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: false }));
    if (name === "days" || name === "times")
      setErrors((prev) => ({ ...prev, when: false }));
  };

  const getService = () => SERVICES.find((s) => s.value === formData.service);

  const svc = getService();
  const whenParts = [
    formData.days.join(", "),
    formData.times.join(", ").toLowerCase(),
    formData.from ? `from ${formData.from}` : "",
  ].filter(Boolean);

  const summary = {
    service: svc?.name ?? "Not chosen yet",
    len: svc ? plain(svc.len) : "—",
    fee: bundleVisit
      ? money(repeat!.bundle!.unit_price)
      : carePlan
        ? money(carePlan.total)
        : svc
          ? plain(svc.fee)
          : "—",
    format: formData.format || "—",
    when: formData.slot
      ? new Intl.DateTimeFormat("en-IN", {
          dateStyle: "medium",
          timeStyle: "short",
          timeZone: "Asia/Kolkata",
        }).format(new Date(formData.slot)) + " IST"
      : whenParts.join(" · ") || "—",
  };

  function changeStep(next: number) {
    setErrors({});
    setSubmitError("");
    setStep(next);
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitError("");
    const checks: Record<string, boolean>[] = [
      { plan: !!carePlan && (!plansAvailable || checkingPlans) },
      {
        format: !formData.format,
        when:
          !formData.slot && (!formData.days.length || !formData.times.length),
        from: !formData.slot && !!formData.from && formData.from < minDate,
      },
      {
        name: !formData.name.trim(),
        email: !/^\S+@\S+\.\S+$/.test(formData.email.trim()),
        consent: !formData.consent,
      },
    ];
    const invalidStep = checks.findIndex(
      (group, i) => i <= step && Object.values(group).some(Boolean),
    );
    if (invalidStep >= 0) {
      setStep(invalidStep);
      const problems = checks[invalidStep];
      setErrors(problems);
      const firstError = Object.keys(problems).find((key) => problems[key]);
      const fields: Record<string, string> = {
        format: "#s-format input",
        when: "#s-when input",
        from: "#s-when input",
        name: "#b-name",
        email: "#b-email",
        consent: "#b-consent",
      };
      requestAnimationFrame(() => {
        const target =
          firstError && fields[firstError]
            ? document.querySelector<HTMLElement>(fields[firstError])
            : null;
        target?.focus({ preventScroll: true });
        target?.scrollIntoView({ block: "center", behavior: "instant" });
      });
      return;
    }
    if (step < 2) {
      changeStep(step + 1);
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/booking", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(repeatId && repeat
            ? {
                repeat_of: repeatId,
                ...(bundleVisit ? { bundle_visit: true } : {}),
              }
            : {}),
          service_type: formData.service,
          psychologist_id: formData.psychologist_id || null,
          slot: formData.slot || null,
          calendar_consent: formData.calendar_consent,
          client_request_id: requestId,
          format: formData.format,
          preferred_days: formData.days,
          preferred_times: formData.times,
          earliest_date: formData.slot ? null : formData.from || null,
          name: formData.name,
          email: formData.email,
          phone: formData.phone || null,
          is_returning: formData.first === "I'm a returning client",
          note: formData.note || null,
          consent: formData.consent,
          ...(carePlan ? { care_plan: effectivePlan } : {}),
        }),
      });
      const result = await res.json();
      if (!res.ok && res.status === 409 && formData.slot) {
        setFormData((previous) => ({ ...previous, slot: "" }));
        setSlotRevision((revision) => revision + 1);
        setStep(1);
      }
      if (!res.ok)
        throw new Error(
          result.error ||
            "Your request could not be sent. Please try again. Your details are still here.",
        );
      setNotificationPending(result.notification !== "sent");
      setStatusUrl(
        typeof result.status_url === "string" ? result.status_url : "",
      );
      setSent(true);
    } catch (error) {
      setSubmitError(
        error instanceof Error
          ? error.message
          : "Your request could not be sent. Please try again.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (sent) {
    const earliestDate = formData.from
      ? new Date(`${formData.from}T12:00:00`).toLocaleDateString("en-IN", {
          day: "numeric",
          month: "long",
          year: "numeric",
        })
      : "Flexible";
    return (
      <section
        className="booking-receipt-page"
        aria-label="Booking request received"
      >
        <div
          className="booking-receipt"
          ref={confirmationRef}
          tabIndex={-1}
          aria-labelledby="receipt-title"
        >
          <header className="booking-receipt-header">
            <p className="booking-receipt-status">
              <span aria-hidden="true">
                <svg viewBox="0 0 24 24">
                  <path d="m6 12 4 4 8-8" />
                </svg>
              </span>
              Safely received
            </p>
            <h1 id="receipt-title">Request received.</h1>
            <p className="booking-receipt-thanks">
              Thank you, {formData.name.trim()}. We’ll reply to{" "}
              <strong>{formData.email.trim()}</strong> within 24 hours to
              arrange a time together.
            </p>
            <p className="booking-receipt-pending">
              Awaiting therapist confirmation <span aria-hidden="true">·</span>{" "}
              No payment taken
            </p>
          </header>

          <section
            className="booking-receipt-summary"
            aria-labelledby="receipt-summary-title"
          >
            <h2 id="receipt-summary-title">The preferences you shared</h2>
            <dl>
              <div>
                <dt>Psychologist</dt>
                <dd>{psychologistName}</dd>
              </div>
              <div>
                <dt>Support</dt>
                <dd>
                  {summary.service}
                  <span>
                    {summary.len} · {summary.fee}
                  </span>
                </dd>
              </div>
              <div>
                <dt>How we’ll meet</dt>
                <dd>{summary.format}</dd>
              </div>
              {bundleVisit && (
                <div>
                  <dt>Plan</dt>
                  <dd>Next session in your existing bundle</dd>
                </div>
              )}
              {carePlan && (
                <div>
                  <dt>Care plan</dt>
                  <dd>
                    {planLabel(carePlan)}
                    <span>
                      {money(carePlan.total)} provisional total · therapist
                      confirmation required
                    </span>
                  </dd>
                </div>
              )}
              <div>
                <dt>
                  {formData.slot ? "Requested time" : "Preferred days & times"}
                </dt>
                <dd>{summary.when}</dd>
              </div>
              <div>
                <dt>{formData.slot ? "Time zone" : "Earliest date"}</dt>
                <dd>{formData.slot ? "India Standard Time" : earliestDate}</dd>
              </div>
            </dl>
          </section>

          {notificationPending && (
            <p className="booking-receipt-notice" role="status">
              Your request is saved. Email notification is currently
              unavailable, so you can also{" "}
              <a href="mailto:ishatiwari1706@gmail.com">
                contact your therapist directly
              </a>
              . There’s no need to submit another request.
            </p>
          )}

          {statusUrl && (
            <p className="booking-receipt-track">
              Bookmark this private link to check your booking status and, once
              confirmed, your meeting details:{" "}
              <a href={statusUrl}>View booking status</a>
            </p>
          )}

          <footer className="booking-receipt-footer">
            <Link className="clean-btn-primary" href="/therapy/#journey-h">
              What to expect from therapy <span aria-hidden="true">→</span>
            </Link>
            <Link className="booking-receipt-contact" href="/contact/">
              Have a question? Contact us
            </Link>
          </footer>
        </div>
      </section>
    );
  }

  if (repeatId && (!repeat || repeatError)) {
    return (
      <section className="guided-intro wrap" aria-live="polite">
        <h1>Book your next session</h1>
        <p>{repeatError || "Loading your previous booking…"}</p>
        {repeatError && (
          <div className="guided-recovery">
            <Link
              className="btn"
              href={`/booking/status/${encodeURIComponent(repeatId)}`}
            >
              Open my private booking
            </Link>
            <Link href="/booking/">Start a new request</Link>
          </div>
        )}
      </section>
    );
  }
  return (
    <div className="guided-booking">
      <header className="guided-intro wrap">
        <Link href="/therapy/">← Therapy</Link>
        <h1>{repeat ? "Book your next session" : "Book a session or plan"}</h1>
        <p>
          Choose your care and a time that suits you. Your therapist will reply
          within 24 hours.
        </p>
      </header>
      <section className="guided-content" aria-label="Booking request">
        <div className="wrap book-grid">
          <form
            className="book-form"
            onSubmit={handleSubmit}
            noValidate
            aria-busy={submitting}
          >
            <div className="guided-progress">
              <h2 ref={stepRef} tabIndex={-1}>
                Step {step + 1} of 3 · {STEPS[step]}
              </h2>
              <ol aria-label="Booking progress">
                {STEPS.map((label, index) => (
                  <li
                    key={label}
                    aria-current={index === step ? "step" : undefined}
                    data-complete={index < step}
                  >
                    <span aria-hidden="true" />
                    {label}
                  </li>
                ))}
              </ol>
            </div>
            <div className="guided-panel" hidden={step !== 0}>
              <CarePlanSelector
                service={formData.service}
                value={effectivePlan}
                onChange={setPlanSelection}
                available={plansAvailable}
                checking={checkingPlans}
              >
                <label className="plan-service">
                  <span>Type of support</span>
                  <select
                    name="service"
                    value={formData.service}
                    onChange={handleChange}
                  >
                    {SERVICES.map((service) => (
                      <option key={service.value} value={service.value}>
                        {service.name} · {service.fee}
                      </option>
                    ))}
                  </select>
                </label>
              </CarePlanSelector>
            </div>
            <div className="guided-panel" hidden={step !== 1}>
              {bundleVisit ? (
                <section className="step guided-bundle">
                  <h2>Your next bundle session</h2>
                  <p>
                    {summary.service} · {psychologistName} · {summary.format}
                  </p>
                  <p>
                    {repeat!.bundle!.remaining} available to request ·{" "}
                    {summary.fee} per session
                  </p>
                </section>
              ) : (
                <>
                  <PsychologistSelector
                    value={formData.psychologist_id}
                    onChange={(value) =>
                      setFormData((previous) => ({
                        ...previous,
                        psychologist_id: value,
                        slot: "",
                      }))
                    }
                    onNameChange={setPsychologistName}
                  />
                  <fieldset className="step" id="s-format">
                    <legend>
                      <h2>How would you like to meet?</h2>
                    </legend>
                    <div className="choices two-up">
                      <label className="choice">
                        <input
                          type="radio"
                          name="format"
                          value="Online (video)"
                          checked={formData.format === "Online (video)"}
                          onChange={handleChange}
                          required
                        />
                        <b>Online</b>
                        <span>Video session, anywhere in India</span>
                      </label>
                      <label className="choice">
                        <input
                          type="radio"
                          name="format"
                          value="In person, Bengaluru"
                          checked={formData.format === "In person, Bengaluru"}
                          onChange={handleChange}
                        />
                        <b>In person</b>
                        <span>Bengaluru</span>
                      </label>
                    </div>
                    <p className="err" id="e-format" hidden={!errors.format}>
                      Choose online or in person.
                    </p>
                  </fieldset>
                </>
              )}
              {formData.psychologist_id && formData.service && (
                <fieldset className="step">
                  <legend>
                    <h2>
                      {carePlan
                        ? "Choose your first session"
                        : "Choose an available time"}
                    </h2>
                  </legend>
                  <SlotPicker
                    key={slotRevision}
                    psychologistId={formData.psychologist_id}
                    service={formData.service}
                    value={formData.slot}
                    onChange={(slot) =>
                      setFormData((previous) => ({ ...previous, slot }))
                    }
                  />
                </fieldset>
              )}
              {!formData.slot && (
                <WhenSelector
                  days={formData.days}
                  times={formData.times}
                  from={formData.from}
                  minDate={minDate}
                  whenError={!!errors.when}
                  dateError={!!errors.from}
                  onDaysChange={(days) => {
                    setFormData((prev) => ({ ...prev, days }));
                    clearWhenErrors();
                  }}
                  onTimesChange={(times) => {
                    setFormData((prev) => ({ ...prev, times }));
                    clearWhenErrors();
                  }}
                  onDateChange={(from) => {
                    setFormData((prev) => ({ ...prev, from }));
                    clearWhenErrors();
                  }}
                />
              )}
            </div>
            <div className="guided-panel" hidden={step !== 2}>
              <section className="step guided-review">
                <h2>Review your appointment</h2>
                <p>
                  {summary.service} · {psychologistName}
                </p>
                <p>
                  {summary.format} · {summary.when}
                </p>
                <strong>
                  {bundleVisit
                    ? "Existing bundle session"
                    : carePlan
                      ? planLabel(carePlan)
                      : "One session"}{" "}
                  · {summary.fee}
                </strong>
                <button type="button" onClick={() => changeStep(1)}>
                  Edit appointment
                </button>
              </section>
              <fieldset className="step" id="s-you">
                <legend>
                  <h2>About you</h2>
                </legend>
                <div className="two">
                  <div className="field">
                    <label htmlFor="b-name">Name</label>
                    <input
                      id="b-name"
                      name="name"
                      autoComplete="name"
                      required
                      value={formData.name}
                      onChange={handleChange}
                      aria-invalid={errors.name}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="b-email">Email</label>
                    <input
                      readOnly={bundleVisit}
                      id="b-email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      required
                      value={formData.email}
                      onChange={handleChange}
                      aria-invalid={errors.email}
                    />
                  </div>
                </div>
                <div className="two">
                  <div className="field">
                    <label htmlFor="b-phone">
                      Phone or WhatsApp{" "}
                      <span className="opt-l">(optional)</span>
                    </label>
                    <input
                      id="b-phone"
                      name="phone"
                      type="tel"
                      autoComplete="tel"
                      value={formData.phone}
                      onChange={handleChange}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="b-first">Have you seen us before?</label>
                    <select
                      id="b-first"
                      name="first"
                      value={formData.first}
                      onChange={handleChange}
                    >
                      <option>This would be my first session</option>
                      <option>I'm a returning client</option>
                    </select>
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="b-note">
                    Anything you'd like us to know{" "}
                    <span className="opt-l">(optional)</span>
                  </label>
                  <textarea
                    id="b-note"
                    name="note"
                    placeholder="For example, a language preference, or whether you'd prefer a female therapist"
                    value={formData.note}
                    onChange={handleChange}
                  />
                  <p className="hint">
                    Please keep this brief. There's no need to share health
                    details here; we'll talk about what brings you in during
                    your first session.
                  </p>
                </div>
                <label className="consent-row" htmlFor="calendar-consent">
                  <input
                    id="calendar-consent"
                    type="checkbox"
                    checked={formData.calendar_consent}
                    onChange={(e) =>
                      setFormData((previous) => ({
                        ...previous,
                        calendar_consent: e.target.checked,
                      }))
                    }
                  />
                  <span className="consent-text">
                    Email me a Google Calendar invitation. This shares my email
                    and appointment time with Google. Clinical information is
                    never included.
                  </span>
                </label>
                <div className="consent-card">
                  <label className="consent-row" htmlFor="b-consent">
                    <input
                      type="checkbox"
                      name="consent"
                      id="b-consent"
                      checked={formData.consent}
                      onChange={handleChange}
                      required
                    />
                    <span className="consent-text">
                      <strong>
                        I understand Manoyuti is not an emergency service
                      </strong>
                      , and I am happy to be contacted about this booking
                      request.
                    </span>
                  </label>
                  <div className="consent-policy-note">
                    <svg
                      width="15"
                      height="15"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
                      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                    </svg>
                    <span>
                      Your details are kept strictly confidential. Please review
                      our{" "}
                      <Link
                        href="/terms-conditions/"
                        className="policy-link"
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Terms &amp; Conditions
                      </Link>
                      ,{" "}
                      <Link
                        href="/policies/#privacy"
                        className="policy-link"
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Privacy Policy
                      </Link>{" "}
                      and{" "}
                      <Link
                        href="/policies/#cancellation"
                        className="policy-link"
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Cancellation Policy
                      </Link>
                      .
                    </span>
                  </div>
                </div>
                <p
                  className="err"
                  id="e-you"
                  hidden={!errors.consent && !errors.name && !errors.email}
                >
                  Please fill in your name, valid email, and confirm the
                  acknowledgment box above.
                </p>
              </fieldset>
            </div>
            {submitError && (
              <p className="booking-error" role="alert">
                {submitError}{" "}
                {repeatId && (
                  <Link
                    href={`/booking/status/${encodeURIComponent(repeatId)}`}
                  >
                    Open private booking
                  </Link>
                )}{" "}
                <Link href="/contact/">Contact us</Link>
              </p>
            )}
            <div className="guided-actions">
              {step > (bundleVisit ? 1 : 0) && (
                <button
                  type="button"
                  disabled={submitting}
                  className="guided-back"
                  onClick={() => changeStep(step - 1)}
                >
                  Back
                </button>
              )}
              <button
                type="submit"
                className="guided-next"
                disabled={
                  submitting ||
                  (step === 0 &&
                    !!carePlan &&
                    (!plansAvailable || checkingPlans))
                }
              >
                {submitting
                  ? "Sending request…"
                  : step === 2
                    ? "Send booking request"
                    : "Continue"}
                <span aria-hidden="true">→</span>
              </button>
            </div>
          </form>

          <aside className="summary" aria-labelledby="sum-h">
            <div className="sum-box green">
              <h2 id="sum-h">Your request</h2>
              <dl className="sum" aria-live="polite">
                <div>
                  <dt>Psychologist</dt>
                  <dd>{psychologistName}</dd>
                </div>
                <div>
                  <dt>Service</dt>
                  <dd>{summary.service}</dd>
                </div>
                <div>
                  <dt>Length</dt>
                  <dd>{summary.len}</dd>
                </div>
                <div>
                  <dt>Plan</dt>
                  <dd>
                    {bundleVisit
                      ? "Existing bundle"
                      : carePlan
                        ? planLabel(carePlan)
                        : "Single session"}
                  </dd>
                </div>
                <div>
                  <dt>{carePlan ? "Provisional total" : "Fee"}</dt>
                  <dd>{summary.fee}</dd>
                </div>
                <div>
                  <dt>Where</dt>
                  <dd>{summary.format}</dd>
                </div>
                <div>
                  <dt>When</dt>
                  <dd>{summary.when}</dd>
                </div>
              </dl>
              {carePlan && (
                <p className="plan-summary-note">
                  {money(carePlan.unit_price)} per session. Your therapist
                  confirms the plan, price and remaining schedule. No payment
                  taken here.
                </p>
              )}
            </div>
            <aside className="booking-check-link">
              <Link
                href="/wellbeing-check/"
                target="_blank"
                rel="noopener noreferrer"
              >
                Take a private wellbeing check-in ↗
              </Link>
              <small>Optional · 2 minutes · Opens in a new tab</small>
            </aside>
            <div className="sum-box">
              <h3>What happens next</h3>
              <ul className="ticks">
                <li>We reply within 24 hours with a confirmed time.</li>
                <li>
                  You receive a short intake form to fill in before you meet.
                </li>
                <li>
                  Pay by UPI or credit card before your session; details come
                  with your confirmation.
                </li>
                <li>
                  Need to change the time? Give us 24 hours' notice.{" "}
                  <Link href="/policies/#cancellation">
                    Cancellation policy
                  </Link>
                </li>
              </ul>
            </div>
            <p className="disclaimer">
              In crisis? Don't wait for a reply. Call Tele-MANAS on{" "}
              <a href="tel:14416">14416</a> (free, 24/7) or go to your nearest
              hospital.
            </p>
          </aside>
        </div>
      </section>
    </div>
  );
}
