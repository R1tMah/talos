import type { OpportunityFilter } from "./OpportunityFilter";

/**
 * The filter as query parameters, leaving out defaults, on top of `base`'s other parameters
 * (so ?add=1 and anything else a link carries survive).
 */
export function filterToQuery(f: OpportunityFilter, base = new URLSearchParams()): URLSearchParams {
  const out = new URLSearchParams(base);
  const set = (k: string, v: string | null) => (v ? out.set(k, v) : out.delete(k));
  set("view", f.view === "open" ? null : f.view);
  set("q", f.q);
  set("jd", f.jd ? "1" : null);
  set("org", f.organization);
  set("role", f.role);
  set("from", f.from);
  set("to", f.to);
  set("on", f.dateOn === "applied" && (f.from || f.to) ? "applied" : null);
  return out;
}
