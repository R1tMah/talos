import { fmtUsd } from "@/lib/apiUsage";
import { betaDayOf } from "@/lib/betaDayOf";
import { fmtDay } from "@/lib/date";
import { activityFact } from "./activityFact";
import type { Person } from "./Person";
import { roughCost } from "./roughCost";

const day = (iso: string) => fmtDay(betaDayOf(iso));

/**
 * The one or two facts that matter at a person's stage: once signed up, when they were last
 * active, their rough 30-day Claude cost and how many trackers they log in; while the invite is unused, when they were invited;
 * before that, when they were added and what they've said.
 */
export function personRowMeta(p: Person): string {
  const facts: (string | false | null)[] = [];
  if (p.user) {
    const usage = roughCost(p.user.usage);
    facts.push(p.user.last_active_at ? `Active ${day(p.user.last_active_at)}` : `Joined ${day(p.user.joined_at)}`);
    facts.push(usage.calls ? `${fmtUsd(usage.cost)}${usage.unpriced ? "+" : ""} in 30 days` : "No Claude calls");
    facts.push(p.activity && activityFact(p.activity));
  } else if (p.invite && !p.invite.used_at) {
    facts.push(`Invited ${day(p.invite.invited_at)}`);
  } else if (p.candidate) {
    facts.push(`Added ${day(p.candidate.createdAt)}`);
  }
  facts.push(p.feedback > 0 && `${p.feedback} feedback`, p.last && `last ${fmtDay(p.last)}`);
  return facts.filter(Boolean).join(" · ");
}
