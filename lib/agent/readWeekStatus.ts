import { addDays } from "@/lib/date";
import { loadArchived } from "./archive";
import type { ChatCard } from "./cards";
import type { Ctx } from "./tools";

type J = Record<string, unknown>;

const num = (v: unknown): number | null => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const list = (v: unknown): J[] => (Array.isArray(v) ? (v as J[]) : []);
const failed = (): ChatCard => ({ kind: "failed", detail: "Couldn't read this week's overview." });

/**
 * Reads the 7-day overview directly from `connector_week_overview` (same RPC as MCP
 * `week_overview`), omitting archived tabs and gating spending on the `plaid` feature.
 */
export async function readWeekStatus(ctx: Pick<Ctx, "db" | "today" | "archived" | "features">): Promise<ChatCard> {
  try {
    const archived = ctx.archived ?? (await loadArchived(ctx.db));
    let plaidOn: boolean;
    if (ctx.features !== undefined) {
      plaidOn = ctx.features.has("plaid");
    } else {
      const featRes = await ctx.db.from("user_features").select("feature").eq("enabled", true);
      if (featRes.error) return failed();
      plaidOn = (featRes.data ?? []).some((f) => f.feature === "plaid");
    }

    const today = ctx.today;
    const { data, error } = await ctx.db.rpc("connector_week_overview", { p_end: today, p_today: today });
    if (error || !data || typeof data !== "object" || !("this_week" in data)) return failed();

    const tw = ((data as J).this_week ?? {}) as J;
    const from = typeof tw.from === "string" ? tw.from : addDays(today, -6);
    const to = typeof tw.to === "string" ? tw.to : today;
    const days = num(tw.days) ?? 7;

    const card: Extract<ChatCard, { kind: "week_status" }> = {
      kind: "week_status",
      from,
      to,
      days,
    };

    if (!archived.has("weight")) {
      const w = tw.weight as J | null;
      const entries = num(w?.entries) ?? 0;
      const avgLb = num(w?.avg_lb);
      card.weight = w && entries > 0 && avgLb != null ? { avgLb, entries } : null;
    }

    if (!archived.has("nutrition")) {
      const n = tw.nutrition as J | null;
      const daysLogged = num(n?.days_logged) ?? 0;
      const avgCalories = num(n?.avg_calories);
      const avgProtein = num(n?.avg_protein_g);
      const latestTarget = list(n?.targets)[0];
      const calTarget = num(latestTarget?.calories) ?? undefined;
      const proteinTarget = num(latestTarget?.protein_g) ?? undefined;
      card.nutrition = n && daysLogged > 0 && avgCalories != null && avgProtein != null
        ? {
            daysLogged,
            avgCalories,
            avgProtein,
            ...(calTarget != null ? { calTarget } : {}),
            ...(proteinTarget != null ? { proteinTarget } : {}),
          }
        : null;
    }

    // Lifts (Liftoff imports) is always on and cannot be archived.
    const g = tw.gym as J | null;
    const workouts = num(g?.workouts) ?? 0;
    const daysTrained = num(g?.days_trained) ?? 0;
    card.gym = g && workouts > 0 ? { workouts, daysTrained } : null;

    const showApps = !archived.has("applications");
    const showCbs = !archived.has("callbacks");
    if (showApps || showCbs) {
      const applications = showApps ? (num(tw.applications_sent_count) ?? 0) : undefined;
      const callbacks = showCbs ? list(tw.callbacks).length : undefined;
      const href = showApps ? "/tabs/recruiting?tab=applications" : "/tabs/recruiting?tab=callbacks";
      card.recruiting = (applications ?? 0) > 0 || (callbacks ?? 0) > 0
        ? {
            href,
            ...(applications !== undefined ? { applications } : {}),
            ...(callbacks !== undefined ? { callbacks } : {}),
          }
        : { href };
    }

    if (!archived.has("leetcode")) {
      const lc = tw.leetcode as J | null;
      const attempts = num(lc?.attempts) ?? 0;
      const problems = num(lc?.problems) ?? 0;
      card.leetcode = lc && attempts > 0 ? { attempts, problems } : null;
    }

    if (plaidOn && !archived.has("spending")) {
      const sp = tw.spending as J | null;
      const entries = num(sp?.entries) ?? 0;
      const total = num(sp?.total);
      card.spending = sp && entries > 0 && total != null ? { total, entries } : null;
    }

    return card;
  } catch {
    return failed();
  }
}
