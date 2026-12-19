export const K6_QUESTIONS = [
  "Nervous?",
  "Hopeless?",
  "Restless or fidgety?",
  "So depressed that nothing could cheer you up?",
  "That everything was an effort?",
  "Worthless?",
] as const;
export const K6_RESPONSES = [
  { label: "All of the time", value: 4 },
  { label: "Most of the time", value: 3 },
  { label: "Some of the time", value: 2 },
  { label: "A little of the time", value: 1 },
  { label: "None of the time", value: 0 },
] as const;
export function scoreK6(answers: unknown) {
  if (
    !Array.isArray(answers) ||
    answers.length !== 6 ||
    answers.some(
      (value) =>
        typeof value !== "number" ||
        !Number.isInteger(value) ||
        value < 0 ||
        value > 4,
    )
  )
    throw new Error("Answer all six questions to see your result.");
  const score = (answers as number[]).reduce((sum, value) => sum + value, 0);
  return {
    score,
    elevated: score >= 13,
    explanation:
      score >= 13
        ? "Your answers suggest a higher level of psychological distress over the past 30 days. Consider discussing how you’ve been feeling with a qualified mental health professional."
        : "Your score is below the commonly used higher-distress threshold. This short check-in can miss concerns, and a lower score doesn’t mean you shouldn’t seek support.",
  };
}
export function validateImpactDays(
  unable: string,
  reduced: string,
): string | null {
  for (const value of [unable, reduced])
    if (value !== "" && (!/^\d{1,2}$/.test(value) || Number(value) > 30))
      return "Enter a whole number of days from 0 to 30.";
  if (Number(unable) + Number(reduced) > 30)
    return "These two answers cover different days, so together they cannot exceed 30.";
  return null;
}
