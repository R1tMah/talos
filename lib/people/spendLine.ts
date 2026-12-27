import { fmtUsd } from "@/lib/apiUsage";
import type { Budget } from "@/lib/claude/Budget";
import { budgetSpend } from "@/lib/claude/budgetSpend";

const cap = (n: number | null) => (n == null ? "no cap" : fmtUsd(n));

/** "Today $0.42 of $2.00 · This month $3.10 of $20.00 (default caps)", or "Never capped" for the owner. */
export function spendLine(b: Budget): string {
  const spent = budgetSpend(b);
  const head = `Today ${fmtUsd(spent.today)}`;
  if (b.owner) return `${head} · This month ${fmtUsd(spent.month)} · Never capped`;
  return `${head} of ${cap(b.daily_cap)} · This month ${fmtUsd(spent.month)} of ${cap(b.monthly_cap)}${b.custom ? "" : " (default caps)"}`;
}
