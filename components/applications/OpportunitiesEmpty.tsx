"use client";

import { IconPlus } from "@/components/Icons";
import { describeFilter } from "@/lib/recruiting/describeFilter";
import { OPPORTUNITY_GROUPS } from "@/lib/recruiting/OPPORTUNITY_GROUPS";
import type { OpportunityFilter } from "@/lib/recruiting/OpportunityFilter";
import type { OpportunityView } from "@/lib/recruiting/opportunityView";
import css from "./Opportunities.module.css";

/**
 * What shows instead of rows: for a brand-new account, what an opportunity is and how to add one;
 * for a filter that matches nothing, which filter, and a way out of it.
 */
export function OpportunitiesEmpty({ total, filter, view, onAdd, onImport, onClear, onView }: {
  /** Every opportunity the account has, before any filter. */
  total: number;
  filter: OpportunityFilter;
  view: OpportunityView;
  onAdd: () => void;
  onImport: () => void;
  onClear: () => void;
  onView: (v: OpportunityFilter["view"]) => void;
}) {
  if (total === 0) {
    return (
      <div className={`card ${css.empty}`}>
        <p className="cell-main">No opportunities yet</p>
        <p className="muted" style={{ fontSize: "var(--t-sm)" }}>
          An opportunity is a role you&rsquo;re considering. Save it when you find it, mark it applied when you send
          your application, and update its status until it closes. Everything stays here, including closed ones.
        </p>
        <span style={{ display: "flex", gap: "var(--s-2)", flexWrap: "wrap" }}>
          <button type="button" className="btn btn-primary btn-sm" onClick={onAdd}>
            <IconPlus size={14} /> Add opportunity
          </button>
          <button type="button" className="btn btn-sm" onClick={onImport}>Import CSV</button>
        </span>
      </div>
    );
  }
  const narrowing = describeFilter(filter);
  const group = OPPORTUNITY_GROUPS.find((g) => g.key === filter.view)?.label;
  const where = group ? ` in ${group}` : filter.view === "open" ? " among open ones" : "";
  if (narrowing.length) {
    return (
      <div className={`card ${css.empty}`}>
        <p>No opportunities{where} match {narrowing.join(", ")}.</p>
        <span style={{ display: "flex", gap: "var(--s-2)", flexWrap: "wrap" }}>
          <button type="button" className="btn btn-sm" onClick={onClear}>Clear filters</button>
          {filter.view !== "all" && view.all > 0 && (
            <button type="button" className="btn btn-sm" onClick={() => onView("all")}>Show all {view.all} that match</button>
          )}
        </span>
      </div>
    );
  }
  return (
    <div className={`card ${css.empty}`}>
      <p>{filter.view === "open" ? "Nothing open." : `Nothing in ${group ?? "this view"}.`}</p>
      {view.counts.closed > 0 && filter.view !== "closed" && (
        <button type="button" className="btn btn-sm" onClick={() => onView("closed")}>Show {view.counts.closed} closed</button>
      )}
      {filter.view !== "open" && filter.view !== "closed" && (
        <button type="button" className="btn btn-sm" onClick={() => onView("open")}>Show open</button>
      )}
    </div>
  );
}
