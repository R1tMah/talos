// No "use client": pure, so it's unit tested.

/**
 * The summary strip on a database without events: Interviews always, then each other kind the
 * user has logged, as they named it ('OA' second and as "OAs", as it always read). A kind nobody used isn't
 * shown, so a new account sees no assessment jargon.
 */
export function callbackCountItems(counts: Record<string, number>): { label: string; value: number }[] {
  const others = Object.entries(counts)
    .filter(([k, v]) => k !== "Interview" && v > 0)
    .sort(([a], [b]) => Number(b === "OA") - Number(a === "OA"));
  return [
    { label: "Interviews", value: counts.Interview ?? 0 },
    ...others.map(([k, v]) => ({ label: k === "OA" ? "OAs" : k, value: v })),
  ];
}
