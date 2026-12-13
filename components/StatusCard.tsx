import Link from "next/link";
import type { ChatCard } from "@/lib/agent/cards";
import { fmtDay, fmtNum, logicalToday } from "@/lib/date";

const d1 = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const money = (n: number) => `$${n.toFixed(2)}`;

function StatusRow({ label, href, value, sub }: { label: string; href: string; value: string; sub?: string }) {
  return (
    <div className="status-row">
      <Link href={href} className="status-link">
        {label}
      </Link>
      <span className="eod-val num">{value}</span>
      {sub && <span className="status-sub num">{sub}</span>}
    </div>
  );
}

/** Factual numbers-only summary card for "today" and "week" status queries. */
export function StatusCard({ card }: { card: Extract<ChatCard, { kind: "today_status" | "week_status" }> }) {
  if (card.kind === "today_status") {
    const title = card.date === logicalToday() ? `Today · ${fmtDay(card.date)}` : fmtDay(card.date);
    const targetText = card.targets ? `${fmtNum(Math.round(card.targets.calories))} cal · ${d1(card.targets.protein)} g protein` : null;
    return (
      <div className="rc">
        <span className="label">{title}</span>
        <div className="status-rows">
          {card.nutrition !== undefined && (
            <StatusRow
              label="Nutrition"
              href="/tabs/nutrition"
              value={
                card.nutrition
                  ? `${fmtNum(Math.round(card.nutrition.calories))}${card.targets ? ` / ${fmtNum(Math.round(card.targets.calories))}` : ""} cal · ${d1(card.nutrition.protein)}${card.targets ? ` / ${d1(card.targets.protein)}` : ""} g protein`
                  : "no entries"
              }
              sub={
                card.nutrition
                  ? `${plural(card.nutrition.entries, "entry", "entries")}${card.nutrition.estimates > 0 ? ` · ${plural(card.nutrition.estimates, "estimate")}` : ""}`
                  : targetText
                    ? `Target: ${targetText}`
                    : undefined
              }
            />
          )}
          {card.weight !== undefined && (
            <StatusRow
              label="Weight"
              href="/tabs/weight"
              value={card.weight ? `${card.weight.lb.toFixed(1)} lb (${fmtDay(card.weight.date)})` : "no entries"}
            />
          )}
          {card.spending !== undefined && (
            <StatusRow
              label={card.spending ? card.spending.category : "Food & drink"}
              href="/finances?view=spending"
              value={card.spending ? `${money(card.spending.total)} · ${plural(card.spending.entries, "entry", "entries")}` : "no entries"}
            />
          )}
        </div>
      </div>
    );
  }

  const recruitingParts: string[] = [];
  if (card.recruiting?.applications) recruitingParts.push(plural(card.recruiting.applications, "application"));
  if (card.recruiting?.callbacks) recruitingParts.push(plural(card.recruiting.callbacks, "callback"));

  return (
    <div className="rc">
      <span className="label">
        Week · {fmtDay(card.from)} – {fmtDay(card.to)}
      </span>
      <div className="status-rows">
        {card.weight !== undefined && (
          <StatusRow
            label="Weight"
            href="/tabs/weight"
            value={card.weight ? `${d1(card.weight.avgLb)} lb avg · ${plural(card.weight.entries, "entry", "entries")}` : "no entries"}
          />
        )}
        {card.nutrition !== undefined && (
          <StatusRow
            label="Nutrition"
            href="/tabs/nutrition"
            value={
              card.nutrition
                ? `${card.nutrition.daysLogged} of ${card.days} days · ${fmtNum(Math.round(card.nutrition.avgCalories))}${card.nutrition.calTarget != null ? ` / ${fmtNum(Math.round(card.nutrition.calTarget))}` : ""} cal · ${d1(card.nutrition.avgProtein)}${card.nutrition.proteinTarget != null ? ` / ${d1(card.nutrition.proteinTarget)}` : ""} g/day`
                : "no entries"
            }
          />
        )}
        {card.gym !== undefined && (
          <StatusRow
            label="Lifts"
            href="/tabs/lifts"
            value={card.gym ? `${plural(card.gym.workouts, "workout")} · ${card.gym.daysTrained} of ${card.days} days` : "no entries"}
          />
        )}
        {card.recruiting !== undefined && (
          <StatusRow
            label="Recruiting"
            href={card.recruiting ? card.recruiting.href : "/tabs/recruiting?tab=applications"}
            value={recruitingParts.length ? recruitingParts.join(" · ") : "no entries"}
          />
        )}
        {card.leetcode !== undefined && (
          <StatusRow
            label="LeetCode"
            href="/tabs/interviews?tab=leetcode"
            value={card.leetcode ? `${plural(card.leetcode.problems, "problem")} · ${plural(card.leetcode.attempts, "attempt")}` : "no entries"}
          />
        )}
        {card.spending !== undefined && (
          <StatusRow
            label="Spending"
            href="/finances?view=spending"
            value={card.spending ? `${money(card.spending.total)} · ${plural(card.spending.entries, "entry", "entries")}` : "no entries"}
          />
        )}
      </div>
    </div>
  );
}
