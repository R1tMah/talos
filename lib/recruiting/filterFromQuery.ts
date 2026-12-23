import { NO_FILTER } from "./NO_FILTER";
import { OPPORTUNITY_GROUPS } from "./OPPORTUNITY_GROUPS";
import type { OpportunityFilter } from "./OpportunityFilter";

const VIEWS = new Set<string>(["open", "all", ...OPPORTUNITY_GROUPS.map((g) => g.key)]);
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The filter a link carries (filterToQuery writes it); anything unrecognized is the default. */
export function filterFromQuery(q: URLSearchParams): OpportunityFilter {
  const view = q.get("view") ?? "";
  const day = (k: string) => (DAY.test(q.get(k) ?? "") ? q.get(k)! : "");
  return {
    view: VIEWS.has(view) ? (view as OpportunityFilter["view"]) : NO_FILTER.view,
    q: q.get("q") ?? "",
    jd: q.get("jd") === "1",
    organization: q.get("org") ?? "",
    role: q.get("role") ?? "",
    from: day("from"),
    to: day("to"),
    dateOn: q.get("on") === "applied" ? "applied" : "captured",
  };
}
