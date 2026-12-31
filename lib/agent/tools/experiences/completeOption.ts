import type { Resolved } from "../Resolved";
import type { PendingExp } from "./PendingExp";

/** Card fields for checking a pending item off. */
export const completeOption = (e: PendingExp) => ({
  resolved: { mode: "complete", id: e.id, title: e.title } as Resolved,
  fields: [["Done", e.title], ["Category", e.category], ...(e.recommended_by ? [["Recommended by", e.recommended_by] as [string, string]] : [])] as [string, string][],
});
