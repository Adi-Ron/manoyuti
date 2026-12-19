import { quoteCarePlan, CarePlanError } from "./care-plans";
const SERVICES = ["individual", "couples", "assessment", "fertility", "unsure"];
const FORMATS = ["Online (video)", "In person, Bengaluru"];
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const TIMES = ["Morning", "Afternoon", "Evening"];

export class BookingValidationError extends Error {}

export function validateBooking(
  input: unknown,
  today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }),
) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new BookingValidationError("Please send a valid booking request.");
  }
  const body = input as Record<string, unknown>;
  const text = (key: string, max: number, required = false) => {
    const value = body[key];
    if (value == null || value === "") {
      if (required)
        throw new BookingValidationError(`Please provide your ${key}.`);
      return null;
    }
    if (
      typeof value !== "string" ||
      value.trim().length > max ||
      (required && !value.trim())
    ) {
      throw new BookingValidationError(`Please check your ${key}.`);
    }
    return value.trim() || null;
  };
  const choice = (key: string, allowed: string[]) => {
    if (
      typeof body[key] !== "string" ||
      !allowed.includes(body[key] as string)
    ) {
      throw new BookingValidationError(
        "Please choose a service and session format.",
      );
    }
    return body[key] as string;
  };
  const choices = (key: string, allowed: string[]) => {
    const values = body[key];
    if (
      !Array.isArray(values) ||
      !values.length ||
      values.length > allowed.length ||
      values.some(
        (value) => typeof value !== "string" || !allowed.includes(value),
      )
    ) {
      throw new BookingValidationError(
        "Please choose at least one available day and time of day.",
      );
    }
    return Array.from(new Set(values)) as string[];
  };

  const service_type = choice("service_type", SERVICES);
  const format = choice("format", FORMATS);
  const slot = text("slot", 40);
  if (
    slot &&
    (!/^20\d{2}-\d{2}-\d{2}T/.test(slot) || !Number.isFinite(Date.parse(slot)))
  )
    throw new BookingValidationError("Choose a valid appointment time.");
  const selected = slot ? new Date(Date.parse(slot) + 330 * 60000) : null;
  const preferred_days = selected
    ? [DAYS[(selected.getUTCDay() + 6) % 7]]
    : choices("preferred_days", DAYS);
  const preferred_times = selected
    ? [
        selected.getUTCHours() < 12
          ? "Morning"
          : selected.getUTCHours() < 17
            ? "Afternoon"
            : "Evening",
      ]
    : choices("preferred_times", TIMES);
  const name = text("name", 120, true)!;
  const psychologist_id = text("psychologist_id", 36);
  if (
    psychologist_id &&
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      psychologist_id,
    )
  )
    throw new BookingValidationError(
      "Please choose an available psychologist.",
    );
  if (slot && !psychologist_id)
    throw new BookingValidationError("Choose a psychologist for this time.");
  const client_request_id = text("client_request_id", 36);
  if (
    client_request_id &&
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      client_request_id,
    )
  )
    throw new BookingValidationError("Refresh the booking form and try again.");
  if (
    body.calendar_consent != null &&
    typeof body.calendar_consent !== "boolean"
  )
    throw new BookingValidationError(
      "Check your calendar invitation preference.",
    );
  const email = text("email", 254, true)!;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw new BookingValidationError("Please enter a valid email address.");
  if (body.consent !== true)
    throw new BookingValidationError(
      "Please confirm the booking acknowledgment.",
    );
  if (body.is_returning != null && typeof body.is_returning !== "boolean")
    throw new BookingValidationError(
      "Please check whether you are a returning client.",
    );
  const earliest_date = text("earliest_date", 10);
  if (earliest_date) {
    const parsed = new Date(`${earliest_date}T00:00:00Z`);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(earliest_date) ||
      Number.isNaN(parsed.getTime()) ||
      parsed.toISOString().slice(0, 10) !== earliest_date ||
      earliest_date < today
    ) {
      throw new BookingValidationError("Please choose today or a future date.");
    }
  }
  let care_plan;
  try {
    care_plan = quoteCarePlan(service_type, body.care_plan);
  } catch (error) {
    if (error instanceof CarePlanError)
      throw new BookingValidationError(error.message);
    throw error;
  }
  return {
    service_type,
    format,
    preferred_days,
    preferred_times,
    name,
    email: email.toLowerCase(),
    phone: text("phone", 40),
    note: text("note", 2000),
    earliest_date,
    is_returning: body.is_returning ?? false,
    consent: true,
    ...(care_plan ? { care_plan } : {}),
    ...(psychologist_id ? { psychologist_id } : {}),
    slot: slot ? new Date(slot).toISOString() : null,
    calendar_consent: body.calendar_consent === true,
    ...(client_request_id ? { client_request_id } : {}),
  };
}
