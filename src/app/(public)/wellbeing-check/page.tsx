import type { Metadata } from "next";
import { K6CheckIn } from "./K6CheckIn";
import "@/styles/wellbeing-check.css";

export const metadata: Metadata = {
  title: "A private wellbeing check-in",
  description:
    "An optional six-question K6 check-in about the past 30 days, with immediate private results. A screening tool, not a diagnosis.",
};
export default function WellbeingCheckPage() {
  return <K6CheckIn />;
}
