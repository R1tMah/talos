import type { MissingField } from "../../cards";
import type { Resolved } from "../Resolved";

/** The fields a new application still needs, asked for rather than defaulted. */
export function missingAppFields(r: Resolved, statuses: string[] = []): MissingField[] {
  const m: MissingField[] = [];
  if (!r.position) m.push({ name: "position", label: "Role", type: "text" });
  if (!r.applied_date) m.push({ name: "applied_date", label: "Date applied", type: "date" });
  if (!r.status) m.push({ name: "status", label: "Status", type: "select", options: statuses });
  return m;
}
