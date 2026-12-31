import { loadOwnerList } from "@/lib/loadOwnerList";
import { DEFAULT_SPEND_CATEGORIES } from "@/lib/spending";
import { loadArchived } from "./archive";
import type { ChatCard } from "./cards";
import type { Ctx } from "./tools/Ctx";

const failed = (): ChatCard => ({ kind: "failed", detail: "Couldn't read today's totals." });

/**
 * Reads today's totals directly from the database (same queries as MCP `today_totals`),
 * omitting archived tabs and gating Food & drink spending on the `plaid` feature.
 */
export async function readTodayStatus(
  ctx: Pick<Ctx, "db" | "today" | "archived" | "features" | "spendCategories">,
): Promise<ChatCard> {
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

    const showNutrition = !archived.has("nutrition");
    const showWeight = !archived.has("weight");
    const showSpending = plaidOn && !archived.has("spending");
    const date = ctx.today;

    const [day, estimates, targets, weight, spending, categories] = await Promise.all([
      showNutrition ? ctx.db.from("daily_totals").select("calories, protein_g, entries").eq("logical_date", date).maybeSingle() : null,
      showNutrition ? ctx.db.from("food_log").select("id", { count: "exact", head: true }).eq("logical_date", date).eq("is_estimate", true).is("deleted_at", null) : null,
      showNutrition ? ctx.db.rpc("targets_for", { p_date: date }) : null,
      showWeight ? ctx.db.from("weights").select("weight_lb, logical_date").is("deleted_at", null).lte("logical_date", date).order("logical_date", { ascending: false }).limit(1) : null,
      showSpending ? ctx.db.from("spending").select("amount, category").eq("logical_date", date).is("deleted_at", null) : null,
      showSpending ? (ctx.spendCategories ? Promise.resolve(ctx.spendCategories) : loadOwnerList(ctx.db, "spend")) : Promise.resolve(null),
    ]);

    if (day?.error || estimates?.error || targets?.error || weight?.error || spending?.error || (showSpending && !categories)) {
      return failed();
    }

    const card: Extract<ChatCard, { kind: "today_status" }> = { kind: "today_status", date };

    if (showNutrition) {
      const entries = Number(day?.data?.entries ?? 0);
      card.nutrition = day?.data && entries > 0
        ? {
            calories: Number(day.data.calories),
            protein: Number(day.data.protein_g),
            entries,
            estimates: estimates?.count ?? 0,
          }
        : null;
      const tRaw = targets?.data;
      const t = (Array.isArray(tRaw) ? tRaw[0] : tRaw) as { calorie_target?: unknown; protein_target_g?: unknown } | null;
      card.targets = t && t.calorie_target != null && t.protein_target_g != null
        ? { calories: Number(t.calorie_target), protein: Number(t.protein_target_g) }
        : null;
    }

    if (showWeight) {
      const w = weight?.data?.[0];
      card.weight = w ? { lb: Number(w.weight_lb), date: w.logical_date } : null;
    }

    if (showSpending && categories) {
      const food = categories.find((c) => c.key === "food")?.name ?? DEFAULT_SPEND_CATEGORIES.food;
      const spent = (spending?.data ?? []).filter((s) => s.category === food);
      card.spending = spent.length
        ? {
            category: food,
            total: Math.round(spent.reduce((sum, s) => sum + Number(s.amount), 0) * 100) / 100,
            entries: spent.length,
          }
        : null;
    }

    return card;
  } catch {
    return failed();
  }
}
