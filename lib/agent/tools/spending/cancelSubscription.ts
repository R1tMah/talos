import { fmtDay } from "@/lib/date";
import { closest } from "../../fuzzy";
import { priceLabel, type Cadence } from "@/lib/subscriptions";
import type { ToolDef } from "../ToolDef";
import { confidence } from "../confidence";
import { dateFor } from "../dateFor";
import { daysAgo } from "../daysAgo";
import { rpc } from "../rpc";
import { verbatim } from "../verbatim";

export const cancelSubscription: ToolDef = {
  name: "cancel_subscription",
  display: "Cancel subscription",
  definition: {
    name: "cancel_subscription",
    description: "The owner cancelled or stopped a subscription, e.g. 'cancelled Netflix', 'unsubscribed from Hulu', 'stopped paying for ChatGPT'.",
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["name", "days_ago", "confidence"],
      properties: {
        name: { type: "string", description: "The subscription's name, copied exactly as the owner wrote it." },
        days_ago: daysAgo,
        confidence,
      },
    },
  },
  async check(input, ctx) {
    const name = verbatim(input.name, ctx.text);
    if (!name) return { status: "invalid", detail: "No subscription name found in the message." };
    const date = dateFor(input, ctx.today);
    const res = await ctx.db.from("subscriptions").select("id, name, amount, cadence").is("deleted_at", null).is("cancelled_on", null);
    const subs = (res.data ?? []).map((s) => ({ ...s, amount: Number(s.amount), cadence: s.cadence as Cadence }));
    const hits = closest(name, subs, (s) => [s.name]);
    if (!hits.length) return { status: "invalid", detail: `No active subscription called "${name}".` };
    const option = (s: (typeof subs)[number]) => ({
      resolved: { id: s.id, name: s.name, date },
      fields: [["Name", s.name], ["Price", priceLabel(s)], ["Cancelled", fmtDay(date)]] as [string, string][],
    });
    // A clear match goes ahead; close calls are asked.
    if (hits.length > 1 && hits[1].score > hits[0].score - 0.15) {
      return { status: "ambiguous", title: "Which subscription?", options: hits.map((h) => option(h.item)) };
    }
    const o = option(hits[0].item);
    return { status: "ready", resolved: o.resolved, fields: o.fields, warnings: [] };
  },
  async commit(r, db) {
    const out = await rpc(db, "set_subscription_cancelled", { p_id: r.id, p_date: r.date, p_tool: "cancel_subscription" });
    if (out?.status !== "saved" || !out.row) return { status: "failed" };
    return { status: "saved", label: `Cancelled ${String(out.row.name)}, ${fmtDay(String(out.row.cancelled_on))}`, actionId: out.action_id ?? null };
  },
};
