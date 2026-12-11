"use client";

import { useEffect, useState } from "react";
import { fmtUsd } from "@/lib/apiUsage";
import type { Budget } from "@/lib/claude/Budget";
import { budgetSpend } from "@/lib/claude/budgetSpend";
import { readBudget } from "@/lib/claude/readBudget";
import { createClient } from "@/utils/supabase/client";

const reset = (iso: string, tz: string, month: boolean) =>
  new Date(iso).toLocaleString("en-US", { timeZone: tz, ...(month ? { month: "long", day: "numeric" } : { hour: "numeric", minute: "2-digit" }) });

/**
 * The signed-in user's Claude spend against their daily and monthly caps (Settings > API usage).
 * Nothing for the owner, who is never capped, or when the caps can't be read.
 */
export function ClaudeLimit() {
  const [b, setB] = useState<Budget | null>(null);
  useEffect(() => {
    readBudget(createClient()).then(setB, () => setB(null));
  }, []);
  if (!b || b.owner) return null;
  const spent = budgetSpend(b);
  const line = (label: string, used: number, cap: number | null, resets: string) => (
    <div className="row">
      <span className="row-label">
        {label}
        <span className="cell-sub" style={{ display: "block" }}>
          {cap == null ? "No cap" : used >= cap ? `Limit reached. Resets ${resets}.` : `Resets ${resets}.`}
        </span>
      </span>
      <span className="row-value num">
        {fmtUsd(used)}
        {cap != null && ` of ${fmtUsd(cap)}`}
      </span>
    </div>
  );
  return (
    <>
      <span className="label group-title">Your limit</span>
      <div className="card list">
        {line("Today", spent.today, b.daily_cap, `at ${reset(b.day_end, b.timezone, false)}`)}
        {line("This month", spent.month, b.monthly_cap, `on ${reset(b.month_end, b.timezone, true)}`)}
      </div>
    </>
  );
}
