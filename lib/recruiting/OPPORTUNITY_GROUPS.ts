import type { OpportunityGroup } from "./OpportunityGroup";

/** Every group in list order, with its plain-language label. */
export const OPPORTUNITY_GROUPS: readonly { key: OpportunityGroup; label: string }[] = [
  { key: "saved", label: "Saved" },
  { key: "applied", label: "Applied" },
  { key: "in_progress", label: "In progress" },
  { key: "unclassified", label: "Unclassified" },
  { key: "closed", label: "Closed" },
];
