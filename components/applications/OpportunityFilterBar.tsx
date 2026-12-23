"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { CLOSURE_LABELS } from "@/lib/recruiting/CLOSURE_LABELS";
import { NO_FILTER } from "@/lib/recruiting/NO_FILTER";
import { OPPORTUNITY_GROUPS } from "@/lib/recruiting/OPPORTUNITY_GROUPS";
import type { OpportunityFilter } from "@/lib/recruiting/OpportunityFilter";
import type { OpportunityView } from "@/lib/recruiting/opportunityView";
import css from "./Opportunities.module.css";

/**
 * The one filter bar: a search box (job descriptions too, on request), the groups with their
 * counts, and Filters for organization, role and dates.
 */
export function OpportunityFilterBar({ filter, onChange, view, organizations }: {
  filter: OpportunityFilter;
  onChange: (f: OpportunityFilter) => void;
  view: OpportunityView;
  /** Suggestions for the organization filter. */
  organizations: string[];
}) {
  const set = (over: Partial<OpportunityFilter>) => onChange({ ...filter, ...over });
  const narrowing = [filter.organization, filter.role, filter.from, filter.to].filter((v) => v.trim()).length;
  const [open, setOpen] = useState(narrowing > 0);
  const panel = useId();
  const orgList = useId();

  const groups = OPPORTUNITY_GROUPS.filter((g) => g.key !== "unclassified" || view.counts.unclassified > 0 || filter.view === "unclassified");
  const shows = (g: string) => filter.view === "all" || filter.view === g || (filter.view === "open" && g !== "closed");

  return (
    <div className={css.filters}>
      <div className={css.searchRow}>
        <input
          className="input"
          type="search"
          placeholder={filter.jd ? "Search everything, job descriptions too" : "Search organization, role, status or resume"}
          aria-label="Search opportunities"
          value={filter.q}
          onChange={(e) => set({ q: e.target.value })}
        />
        <button type="button" className="btn btn-sm" aria-expanded={open} aria-controls={panel} onClick={() => setOpen(!open)}>
          Filters{narrowing > 0 && ` · ${narrowing}`}
        </button>
      </div>
      <label className={css.check}>
        <input type="checkbox" checked={filter.jd} onChange={(e) => set({ jd: e.target.checked })} />
        Also search job descriptions
      </label>
      {open && (
        <div id={panel} className={css.more}>
          <label className="field">
            <span className="label">Organization</span>
            <input className="input" list={orgList} value={filter.organization} onChange={(e) => set({ organization: e.target.value })} />
            <datalist id={orgList}>
              {organizations.map((o) => <option key={o} value={o} />)}
            </datalist>
          </label>
          <label className="field">
            <span className="label">Role</span>
            <input className="input" value={filter.role} onChange={(e) => set({ role: e.target.value })} />
          </label>
          <label className="field">
            <span className="label">Date</span>
            <select className="input" value={filter.dateOn} onChange={(e) => set({ dateOn: e.target.value as OpportunityFilter["dateOn"] })}>
              <option value="captured">Saved on</option>
              <option value="applied">Applied on</option>
            </select>
          </label>
          <label className="field">
            <span className="label">From</span>
            <input className="input num" type="date" value={filter.from} max={filter.to || undefined} onChange={(e) => set({ from: e.target.value })} />
          </label>
          <label className="field">
            <span className="label">To</span>
            <input className="input num" type="date" value={filter.to} min={filter.from || undefined} onChange={(e) => set({ to: e.target.value })} />
          </label>
          {narrowing > 0 && (
            <button type="button" className="btn btn-sm" style={{ alignSelf: "end" }}
              onClick={() => set({ organization: "", role: "", from: "", to: "", dateOn: NO_FILTER.dateOn })}>
              Clear these
            </button>
          )}
        </div>
      )}
      <div className={`seg ${css.groups}`} role="group" aria-label="Show">
        {[
          { value: "open" as const, label: `Open ${view.open}` },
          ...groups.map((g) => ({ value: g.key, label: `${g.label} ${view.counts[g.key]}` })),
          { value: "all" as const, label: `All ${view.all}` },
        ].map((o) => (
          <button key={o.value} type="button" aria-pressed={filter.view === o.value} onClick={() => set({ view: o.value })}>
            {o.label}
          </button>
        ))}
      </div>
      {shows("unclassified") && view.counts.unclassified > 0 && (
        <p className={css.note}>
          Unclassified: {view.counts.unclassified === 1 ? "1 has a status" : `${view.counts.unclassified} have statuses`} with no
          stage yet. Choose stages in <Link href="/settings/applications">Settings › Applications</Link>.
        </p>
      )}
      {shows("closed") && view.closedBy.length > 0 && (
        <p className={css.note}>
          Closed: {view.closedBy.map((c) => `${CLOSURE_LABELS[c.reason ?? "none"]} ${c.n}`).join(" · ")}
        </p>
      )}
    </div>
  );
}
