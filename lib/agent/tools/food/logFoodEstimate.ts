import { fmtDay } from "@/lib/date";
import { foodEstimateError, LIMITS } from "@/lib/validate";
import { moneyTyped } from "@/lib/moneyTyped";
import type { Commit } from "../Commit";
import type { Resolved } from "../Resolved";
import type { ToolDef } from "../ToolDef";
import { confidence } from "../confidence";
import { dateFor } from "../dateFor";
import { daysAgo } from "../daysAgo";
import { g } from "../g";
import { num } from "../num";
import { saveSpending } from "../spending/saveSpending";
import { spendView } from "../spending/spendView";
import { verbatim } from "../verbatim";
import { CALORIES } from "./CALORIES";
import { bareProteinG } from "./bareProteinG";
import { exactMatches } from "./exactMatches";
import { foodView } from "./foodView";
import { saveFoodEstimate } from "./saveFoodEstimate";
import { saveTypedFood } from "./saveTypedFood";

const EXPLICIT_PROTEIN = /\d+(?:\.\d+)?\s*(?:g\s*)?protein\b/i;

export const logFoodEstimate: ToolDef = {
  name: "log_food_estimate",
  display: "Food estimate",
  definition: {
    name: "log_food_estimate",
    description:
      "Estimate calories and protein as ranges for food or drink the owner ate ONLY when: " +
      "(1) it does not match any saved meal or library food in the context, and " +
      "(2) the owner did not type calorie or protein numbers (if they typed numbers, use log_food instead). " +
      "Copy name in the owner's own words. Set price only if they explicitly typed a dollar amount with $ (e.g. '$14.50'), otherwise null.",
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["name", "calories_low", "calories_high", "protein_low", "protein_high", "price", "days_ago", "confidence"],
      properties: {
        name: { type: "string", description: "Short name of the food, copied in the owner's own words." },
        calories_low: { type: "number", description: "Low end of the estimated calorie range." },
        calories_high: { type: "number", description: "High end of the estimated calorie range." },
        protein_low: { type: "number", description: "Low end of the estimated protein range in grams." },
        protein_high: { type: "number", description: "High end of the estimated protein range in grams." },
        price: { type: ["number", "null"], description: "Dollars the owner explicitly typed with a $ for this food (e.g. 14.5 for '$14.50'). Null if no $ amount was typed." },
        days_ago: daysAgo,
        confidence,
      },
    },
  },
  async check(input, ctx) {
    const date = dateFor(input, ctx.today);
    const name = (verbatim(input.name, ctx.text) ?? (typeof input.name === "string" ? input.name : "")).trim();
    if (!name) return { status: "invalid", detail: "No food named." };
    const mealHit = exactMatches(name, ctx.meals)[0];
    if (mealHit) return { status: "invalid", detail: `${mealHit.name} is a saved meal. Log it by name instead of an estimate.` };
    const foodHit = exactMatches(name, ctx.foods)[0];
    if (foodHit) return { status: "invalid", detail: `${foodHit.name} is in your food list. Log it by name instead of an estimate.` };
    if (CALORIES.test(ctx.text) || EXPLICIT_PROTEIN.test(ctx.text) || bareProteinG(ctx.text) != null) {
      return { status: "invalid", detail: "Use the nutrition numbers you typed instead of estimating." };
    }
    const rangeErr = foodEstimateError({
      calories_low: input.calories_low,
      calories_high: input.calories_high,
      protein_low: input.protein_low,
      protein_high: input.protein_high,
    });
    if (rangeErr) return { status: "invalid", detail: rangeErr };
    const cl = input.calories_low as number;
    const ch = input.calories_high as number;
    const pl = input.protein_low as number;
    const ph = input.protein_high as number;
    // Price is kept only when explicitly written with a dollar sign in the message.
    const price =
      typeof input.price === "number" && Number.isFinite(input.price) && input.price > 0 && moneyTyped(input.price, ctx.text)
        ? Math.round(input.price * 100) / 100
        : null;
    const resolved: Resolved = {
      date, description: name, calories_low: cl, calories_high: ch, protein_low: pl, protein_high: ph, price,
    };
    const fields: [string, string][] = [
      ["Food", name],
      ["Calories", `${Math.round(cl)}–${Math.round(ch)} cal (est.)`],
      ["Protein", `${g(pl)}–${g(ph)} g (est.)`],
      ...(price != null ? [["Spending", `$${price.toFixed(2)}`] as [string, string]] : []),
      ["Date", fmtDay(date)],
    ];
    return { status: "ready", resolved, fields, warnings: [] };
  },
  fill(r, values) {
    const cal = Number(values.calories);
    const prot = Number(values.protein_g);
    if (values.calories === "" || values.calories == null || !Number.isFinite(cal) || cal < 0) return "Calories must be a number of 0 or more.";
    if (cal > LIMITS.foodEstimateMaxCalories) return `Calories can't exceed ${LIMITS.foodEstimateMaxCalories} cal.`;
    if (values.protein_g === "" || values.protein_g == null || !Number.isFinite(prot) || prot < 0) return "Protein must be a number of 0 or more.";
    if (prot > LIMITS.foodEstimateMaxProtein) return `Protein can't exceed ${LIMITS.foodEstimateMaxProtein} g.`;
    return { ...r, calories: Math.round(cal), protein_g: Math.round(prot * 10) / 10 };
  },
  async commit(r, db) {
    const attachSpending = async (saved: Extract<Commit, { status: "saved" }>, row: Record<string, unknown>) => {
      if (typeof r.price !== "number" || r.price <= 0) return saved;
      const catRes = await db.rpc("spend_category_for", { p_key: "food" });
      const category = !catRes.error && typeof catRes.data === "string" && catRes.data ? catRes.data : "Other";
      const s = await saveSpending(
        db,
        { date: r.date, amount: r.price, what: String(row.description), category, foodLogId: String(row.id) },
        "log_food_estimate",
      );
      if (s?.status === "saved" && s.row) {
        saved.also = [{
          label: `Spent $${num(s.row.amount).toFixed(2)}, ${String(s.row.what)} (${String(s.row.category)})`,
          actionId: s.action_id ?? null,
          view: spendView(s.row),
        }];
      } else {
        saved.also = [{ label: `Spending $${r.price.toFixed(2)} wasn't saved.`, actionId: null, notSaved: true }];
      }
      return saved;
    };

    // When the user overrides the estimate in Chat, save exact typed macros instead of an estimate range.
    if (r.calories != null && r.protein_g != null) {
      const cal = Number(r.calories), prot = Number(r.protein_g);
      if (!Number.isFinite(cal) || !Number.isFinite(prot) || cal < 0 || prot < 0 || cal > LIMITS.foodEstimateMaxCalories || prot > LIMITS.foodEstimateMaxProtein) {
        return { status: "failed", detail: "Invalid calories or protein." };
      }
      const out = await saveTypedFood(db, { date: r.date, description: r.description, calories: Math.round(cal), protein_g: prot, carbs_g: r.carbs_g, fat_g: r.fat_g }, "log_food_estimate");
      if (out?.status !== "saved" || !out.row) return { status: "failed" };
      const row = out.row;
      return attachSpending({
        status: "saved",
        label: `${String(row.description)}: ${num(row.calories)} cal, ${g(row.protein_g)} g protein`,
        actionId: out.action_id ?? null,
        view: foodView(row, r.date, `${num(row.calories)} cal · ${g(row.protein_g)} g protein`),
      }, row);
    }

    if (foodEstimateError({
      calories_low: r.calories_low, calories_high: r.calories_high,
      protein_low: r.protein_low, protein_high: r.protein_high,
    })) {
      return { status: "failed", detail: "Invalid estimate range." };
    }
    const out = await saveFoodEstimate(
      db,
      {
        date: r.date, description: r.description,
        calories_low: r.calories_low, calories_high: r.calories_high,
        protein_low: r.protein_low, protein_high: r.protein_high, carbs_g: r.carbs_g, fat_g: r.fat_g,
      },
      "log_food_estimate",
    );
    if (out?.status !== "saved" || !out.row) return { status: "failed" };
    const row = out.row;
    const cl = Number(r.calories_low), ch = Number(r.calories_high);
    const pl = Number(r.protein_low), ph = Number(r.protein_high);
    const cal = row.calories != null ? num(row.calories) : Math.round((cl + ch) / 2);
    const prot = row.protein_g != null ? num(row.protein_g) : Math.round(((pl + ph) / 2) * 10) / 10;
    return attachSpending({
      status: "saved",
      label: `${String(row.description)} (est.): ${cal} cal (${Math.round(cl)}–${Math.round(ch)}), ${g(prot)} g protein (${g(pl)}–${g(ph)})`,
      actionId: out.action_id ?? null,
      view: {
        ...foodView(row, r.date, `~${cal} cal (${Math.round(cl)}–${Math.round(ch)}) · ~${g(prot)} g protein (${g(pl)}–${g(ph)})`),
        estimate: true,
      },
    }, row);
  },
};
