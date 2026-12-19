export type PlanCode = "single" | "month" | "quarter" | "halfyear" | "custom";
export type PlanSelection = {
  code: PlanCode;
  months?: number;
  sessions_per_month?: number;
};
export type CarePlan = {
  version: 1;
  code: Exclude<PlanCode, "single">;
  months: number;
  sessions_per_month: number;
  sessions: number;
  unit_price: number;
  total: number;
  currency: "INR";
  provisional: true;
};
export class CarePlanError extends Error {}

const RATES: Record<string, number[]> = {
  individual: [1400, 1300, 1200],
  couples: [2800, 2600, 2400],
  fertility: [1850, 1750, 1600],
};
export const PLAN_OPTIONS = [
  { code: "month", months: 1, label: "1 month" },
  { code: "quarter", months: 3, label: "3 months" },
  { code: "halfyear", months: 6, label: "6 months" },
] as const;
export const supportsCarePlan = (service: string) =>
  Object.hasOwn(RATES, service);
export const money = (amount: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);
export const planLabel = (plan: CarePlan) =>
  `${plan.code === "custom" ? "Custom · " : ""}${plan.months} ${plan.months === 1 ? "month" : "months"} · ${plan.sessions} sessions`;

export function quoteCarePlan(
  service: string,
  input: unknown,
): CarePlan | null {
  if (input == null) return null;
  if (typeof input !== "object" || Array.isArray(input))
    throw new CarePlanError("Choose a valid care plan.");
  const value = input as Record<string, unknown>;
  if (
    Object.keys(value).some(
      (key) => !["code", "months", "sessions_per_month"].includes(key),
    )
  )
    throw new CarePlanError(
      "Please refresh the care-plan quote and try again.",
    );
  if (value.code === "single" && Object.keys(value).length === 1) return null;
  if (!supportsCarePlan(service))
    throw new CarePlanError(
      "Care plans are available for individual, couples and fertility sessions.",
    );
  const preset = PLAN_OPTIONS.find((plan) => plan.code === value.code);
  if (!preset && value.code !== "custom")
    throw new CarePlanError("Choose a valid care plan.");
  if (preset && (value.months != null || value.sessions_per_month != null))
    throw new CarePlanError(
      "Choose Custom to change your plan duration or frequency.",
    );
  const months = preset?.months ?? value.months;
  const frequency = preset ? 4 : value.sessions_per_month;
  if (
    typeof months !== "number" ||
    !Number.isInteger(months) ||
    months < 1 ||
    months > 12 ||
    typeof frequency !== "number" ||
    !Number.isInteger(frequency) ||
    frequency < 1 ||
    frequency > 8
  )
    throw new CarePlanError("Choose 1–12 months and 1–8 sessions per month.");
  const unit = RATES[service][months >= 6 ? 2 : months >= 3 ? 1 : 0];
  return {
    version: 1,
    code: value.code as CarePlan["code"],
    months,
    sessions_per_month: frequency,
    sessions: months * frequency,
    unit_price: unit,
    total: unit * months * frequency,
    currency: "INR",
    provisional: true,
  };
}
