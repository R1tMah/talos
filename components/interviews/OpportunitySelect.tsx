"use client";

import type { OpportunityChoice } from "@/lib/interviews/OpportunityChoice";
import { useOpportunityChoices } from "@/lib/interviews/useOpportunityChoices";

/** Pick one of the user's jobs (saved or applied), or none. Value: the job's opportunity id. */
export function OpportunitySelect({
  value, onChange, label = "Job", choices: given,
}: {
  value: string;
  onChange: (choice: OpportunityChoice | null) => void;
  label?: string;
  /** The caller's own read of the jobs (it needs them too), so they're read once. */
  choices?: OpportunityChoice[] | null | "failed";
}) {
  const own = useOpportunityChoices(given === undefined);
  const choices = given === undefined ? own : given;
  if (choices === "failed") return <span role="alert" className="faint">Couldn’t load your jobs.</span>;
  return (
    <select
      className="input"
      aria-label={label}
      disabled={!choices}
      value={value}
      onChange={(e) => onChange((choices ?? []).find((c) => c.id === e.target.value) ?? null)}
    >
      <option value="">{choices ? "None" : "Loading…"}</option>
      {(choices ?? []).map((c) => (
        <option key={c.id} value={c.id}>
          {c.label}
        </option>
      ))}
    </select>
  );
}
