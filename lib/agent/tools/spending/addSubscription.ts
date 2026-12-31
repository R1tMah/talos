import { fmtDay } from "@/lib/date";
import type { MissingField } from "../../cards";
import { CADENCES, cadenceIn, priceLabel, type Cadence } from "@/lib/subscriptions";
import type { Resolved } from "../Resolved";
import type { ToolDef } from "../ToolDef";
import { confidence } from "../confidence";
import { dateFor } from "../dateFor";
import { daysAgo } from "../daysAgo";
import { num } from "../num";
import { rpc } from "../rpc";
import { typed } from "../typed";
import { verbatim } from "../verbatim";

// This and cancel_subscription use public.subscriptions alone, through its own functions; nothing
// else in Finances (transactions, balances, holdings) is read or written from chat.

const CADENCE_OPTIONS = ["Monthly", "Yearly", "Weekly"];

export const addSubscription: ToolDef = {
  name: "add_subscription",
  display: "Subscription",
  definition: {
    name: "add_subscription",
    description:
      "A recurring subscription the owner started paying for, e.g. 'bought Spotify premium, $11.99 a month', 'subscribed to ChatGPT Plus', " +
      "'got YouTube Premium 13.99/mo'. Not a one-off purchase, and not food.",
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["name", "amount", "cadence", "days_ago", "confidence"],
      properties: {
        name: { type: "string", description: "The subscription's name, copied exactly as the owner wrote it ('Spotify premium')." },
        amount: { type: ["number", "null"], description: "The price the owner typed, unchanged. Null if not said." },
        cadence: {
          anyOf: [{ type: "string", enum: ["monthly", "yearly", "weekly"] }, { type: "null" }],
          description: "How often it bills, only if the owner said ('a month', 'yearly', '/wk'). Null if not said.",
        },
        days_ago: daysAgo,
        confidence,
      },
    },
  },
  async check(input, ctx) {
    const name = verbatim(input.name, ctx.text);
    if (!name) return { status: "invalid", detail: "No subscription name found in the message." };
    const date = dateFor(input, ctx.today);
    const amount = typed(input.amount, ctx.text) && (input.amount as number) > 0 ? (input.amount as number) : null;
    // Only a billing period the message actually names; never a default.
    const said = cadenceIn(ctx.text);
    const cadence = said && input.cadence === said ? said : null;
    const existing = await ctx.db.from("subscriptions").select("name, amount, cadence").is("deleted_at", null).is("cancelled_on", null);
    const dupe = existing.data?.find((s) => s.name.toLowerCase() === name.toLowerCase());
    if (dupe) return { status: "invalid", detail: `${dupe.name} is already in Subscriptions (${priceLabel({ amount: Number(dupe.amount), cadence: dupe.cadence as Cadence })}).` };
    const resolved: Resolved = { name, amount, cadence, date };
    const missing: MissingField[] = [];
    if (amount == null) missing.push({ name: "amount", label: "Price ($)" });
    if (cadence == null) missing.push({ name: "cadence", label: "Billed", type: "select", options: CADENCE_OPTIONS });
    if (missing.length) return { status: "missing", resolved, title: `Add ${name}`, missing };
    const fields: [string, string][] = [["Name", name], ["Price", priceLabel({ amount: amount!, cadence: cadence! })], ["Started", fmtDay(date)]];
    return { status: "ready", resolved, fields, warnings: amount! > 1000 ? [`$${amount} is a lot for a subscription.`] : [] };
  },
  fill(r, values) {
    const out = { ...r };
    if (out.amount == null) {
      const v = Number(values.amount);
      if (!Number.isFinite(v) || v <= 0) return "Price must be more than 0.";
      out.amount = Math.round(v * 100) / 100;
    }
    if (out.cadence == null) {
      const c = String(values.cadence ?? "").toLowerCase();
      if (!CADENCES.includes(c as Cadence)) return "Pick how often it bills.";
      out.cadence = c;
    }
    return out;
  },
  async commit(r, db) {
    const out = await rpc(db, "add_subscription", { p_name: r.name, p_amount: r.amount, p_cadence: r.cadence, p_date: r.date, p_tool: "add_subscription" });
    if (out?.status !== "saved" || !out.row) return { status: "failed" };
    const row = out.row;
    return {
      status: "saved",
      label: `Subscription ${String(row.name)}, ${priceLabel({ amount: num(row.amount), cadence: row.cadence as Cadence })}`,
      actionId: out.action_id ?? null,
    };
  },
};
