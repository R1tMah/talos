import { fmtDay } from "../date";
import type { OpportunityFilter } from "./OpportunityFilter";

/** What narrows the list besides the view, in words, for "No opportunities match …". Empty when nothing does. */
export function describeFilter(f: OpportunityFilter): string[] {
  const out: string[] = [];
  if (f.q.trim()) out.push(`“${f.q.trim()}”`);
  if (f.organization.trim()) out.push(`organization “${f.organization.trim()}”`);
  if (f.role.trim()) out.push(`role “${f.role.trim()}”`);
  const on = f.dateOn === "applied" ? "applied" : "saved";
  if (f.from && f.to) out.push(`${on} ${fmtDay(f.from)}–${fmtDay(f.to)}`);
  else if (f.from) out.push(`${on} from ${fmtDay(f.from)}`);
  else if (f.to) out.push(`${on} until ${fmtDay(f.to)}`);
  return out;
}
