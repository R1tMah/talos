import { fmtDay } from "@/lib/date";
import { DEFAULT_CATEGORY_ROWS, liveCategories, liveCategory } from "@/lib/spending";
import type { Resolved } from "../Resolved";
import type { ToolDef } from "../ToolDef";
import { confidence } from "../confidence";
import { dateFor } from "../dateFor";
import { daysAgo } from "../daysAgo";
import { num } from "../num";
import { typed } from "../typed";
import { verbatim } from "../verbatim";
import { saveSpending } from "./saveSpending";
import { spendView } from "./spendView";

// Logged from Chat only: Chat never reads the bank side of Finances.
export const logSpending: ToolDef = {
  name: "log_spending",
  display: "Spending",
  definition: {
    name: "log_spending",
    description:
      "Money the owner spent, with the amount: 'spent $12 on lunch', 'uber home 18.40', 'chipotle bowl $14.50', 'paid 40 for the textbook'. " +
      "One call per purchase. If it's food or drink they ate, also call log_food for the food itself. Not a subscription (add_subscription).",
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["amount", "what", "category", "days_ago", "confidence"],
      properties: {
        amount: { type: ["number", "null"], description: "The amount the owner typed, unchanged (14.5 for '$14.50'). Null if not said." },
        what: { type: "string", description: "What they bought or paid for, copied exactly as written ('chipotle bowl', 'uber home'), without the amount." },
        // The enum is the owner's live list, filled in per message (withOwnerLists).
        category: { type: "string", enum: liveCategories(DEFAULT_CATEGORY_ROWS), description: "The closest of the owner's categories for what was bought. 'Other' if none fits." },
        days_ago: daysAgo,
        confidence,
      },
    },
  },
  async check(input, ctx) {
    const what = verbatim(input.what, ctx.text);
    if (!what) return { status: "invalid", detail: "Couldn't tell what the money was spent on." };
    const date = dateFor(input, ctx.today);
    // Only a number the owner actually typed; never an estimate.
    const amount = typed(input.amount, ctx.text) && (input.amount as number) > 0 ? Math.round((input.amount as number) * 100) / 100 : null;
    const category = liveCategory(ctx.spendCategories ?? DEFAULT_CATEGORY_ROWS, input.category) ?? "Other";
    const resolved: Resolved = { what, amount, category, date };
    if (amount == null) return { status: "missing", resolved, title: `Spending: ${what}`, missing: [{ name: "amount", label: "Amount ($)" }] };
    const fields: [string, string][] = [["What", what], ["Amount", `$${amount.toFixed(2)}`], ["Category", category], ["Date", fmtDay(date)]];
    return { status: "ready", resolved, fields, warnings: amount > 1000 ? [`$${amount.toFixed(2)} is a lot for one purchase.`] : [] };
  },
  fill(r, values) {
    const v = Number(values.amount);
    if (!Number.isFinite(v) || v <= 0) return "Amount must be more than 0.";
    return { ...r, amount: Math.round(v * 100) / 100 };
  },
  async commit(r, db) {
    const out = await saveSpending(db, { date: r.date, amount: r.amount, what: r.what, category: r.category }, "log_spending");
    if (out?.status !== "saved" || !out.row) return { status: "failed" };
    return { status: "saved", label: `Spent $${num(out.row.amount).toFixed(2)}, ${String(out.row.what)} (${String(out.row.category)})`, actionId: out.action_id ?? null, view: spendView(out.row) };
  },
};
