import { fmtDay } from "@/lib/date";
import { closest, nameScore } from "../../fuzzy";
import type { Resolved } from "../Resolved";
import type { ToolDef } from "../ToolDef";
import { confidence } from "../confidence";
import { dateFor } from "../dateFor";
import { daysAgo } from "../daysAgo";
import { itemLabel } from "../food/itemLabel";
import { norm } from "../norm";
import { num } from "../num";
import { rpc } from "../rpc";
import { typed } from "../typed";
import type { SavedSpendRow } from "./SavedSpendRow";
import { money } from "./money";
import { spendView } from "./spendView";

export const logSavedSpend: ToolDef = {
  name: "log_saved_spend",
  display: "Saved spending",
  definition: {
    name: "log_saved_spend",
    description:
      "One of the owner's saved spendings (see the saved spendings list), named in the message: 'chipotle', 'got my usual latte', " +
      "'2 day passes'. Use only when the owner names a saved spending or one of its other names; any other purchase is log_spending. " +
      "amount only when the owner typed a price for this purchase ('latte, 6.25 today').",
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["name", "count", "amount", "days_ago", "confidence"],
      properties: {
        name: { type: "string", description: "The saved spending's name or other name, as the owner wrote it." },
        count: { type: ["number", "null"], description: "How many, if said ('2 lattes' = 2). Null if not said." },
        amount: { type: ["number", "null"], description: "A price the owner typed for this purchase, unchanged. Null if not said." },
        days_ago: daysAgo,
        confidence,
      },
    },
  },
  async check(input, ctx) {
    const list = ctx.savedSpends ?? [];
    const q = norm(String(input.name ?? ""));
    if (!q) return { status: "invalid", detail: "No saved spending named." };
    const count = typeof input.count === "number" && input.count > 0 && input.count <= 20 ? input.count : 1;
    // Only a price the owner actually typed overrides the saved one; never an estimate.
    const typedAmount = typed(input.amount, ctx.text) && (input.amount as number) > 0 ? Math.round((input.amount as number) * 100) / 100 : null;
    const date = dateFor(input, ctx.today);
    const resolvedFor = (s: SavedSpendRow): Resolved => ({ saved_id: s.id, name: s.name, category: s.category, count, amount: typedAmount, date });
    const fieldsFor = (s: SavedSpendRow, each: number): [string, string][] => [
      ["What", s.name], ["Amount", count === 1 ? money(each) : `${money(each * count)} (${count} × ${money(each)})`], ["Category", s.category], ["Date", fmtDay(date)],
      // Linked to a saved meal: logging it logs the meal too.
      ...(s.meal ? [["Also logs", count === 1 ? s.meal.name : `${s.meal.name} × ${count}`] as [string, string]] : []),
    ];

    const names = (s: SavedSpendRow) => [s.name, ...s.aliases].map(norm);
    const exact = list.filter((s) => names(s).includes(q));
    if (exact.length === 1) {
      const s = exact[0];
      const each = typedAmount ?? s.amount;
      if (each == null) return { status: "missing", resolved: resolvedFor(s), title: `Spending: ${s.name}`, missing: [{ name: "amount", label: "Amount ($)" }] };
      return { status: "ready", resolved: resolvedFor(s), fields: fieldsFor(s, each), warnings: each * count > 1000 ? [`${money(each * count)} is a lot for one purchase.`] : [] };
    }
    // Not one exact name: offer the closest (never log on a guess). Ones with no amount
    // can't be offered without a price, so they need the price typed.
    const partial = list.filter((s) => names(s).some((n) => n.length >= 3 && (n.includes(q) || q.includes(n))));
    const fuzzy = closest(q, list, (s) => [s.name, ...s.aliases]).map((x) => x.item);
    const score = (s: SavedSpendRow) => Math.max(...[s.name, ...s.aliases].map((n) => nameScore(q, n)));
    const pool = exact.length ? exact : [...new Map([...partial, ...fuzzy].map((s) => [s.id, s])).values()].sort((a, b) => score(b) - score(a));
    const options = pool.slice(0, 3).filter((s) => (typedAmount ?? s.amount) != null)
      .map((s) => ({ resolved: resolvedFor(s), fields: fieldsFor(s, (typedAmount ?? s.amount)!) }));
    if (!pool.length) return { status: "invalid", detail: `No saved spending like "${input.name}".` };
    if (!options.length) return { status: "invalid", detail: `${pool[0].name} has no saved amount. Say how much it was.` };
    return { status: "ambiguous", title: "Did you mean…", options };
  },
  fill(r, values) {
    const v = Math.round(Number(values.amount) * 100) / 100;
    if (!Number.isFinite(v) || v <= 0) return "Amount must be more than 0.";
    return { ...r, amount: v };
  },
  async commit(r, db) {
    const out = await rpc(db, "log_saved_spend", { p_date: r.date, p_id: r.saved_id, p_count: r.count ?? 1, p_amount: r.amount ?? null, p_tool: "log_saved_spend" });
    if (out?.status === "missing_amount") return { status: "missing", tool: "log_saved_spend", resolved: r, title: `Spending: ${String(r.name ?? "")}`, missing: [{ name: "amount", label: "Amount ($)" }] };
    if (out?.status === "not_found") return { status: "failed", detail: "That saved spending was deleted." };
    if (out?.status !== "saved" || !out.row) return { status: "failed" };
    // Linked to a meal: the food entry came with it, and the card's Undo (its action) takes both back.
    const food = out.food ? `, plus ${itemLabel(out.food)}` : "";
    const view = spendView(out.row);
    return {
      status: "saved", label: `Spent $${num(out.row.amount).toFixed(2)}, ${String(out.row.what)} (${String(out.row.category)})${food}`, actionId: out.action_id ?? null,
      view: out.food ? { ...view, detail: `${view.detail} · plus ${String(out.food.description)}` } : view,
    };
  },
};
