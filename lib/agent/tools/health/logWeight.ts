import { fmtDay } from "@/lib/date";
import { weightWarnings } from "@/lib/validate";
import type { ToolDef } from "../ToolDef";
import { confidence } from "../confidence";
import { dateFor } from "../dateFor";
import { daysAgo } from "../daysAgo";
import { g } from "../g";
import { num } from "../num";
import { typed } from "../typed";
import { verbatim } from "../verbatim";
import { saveWeight } from "./saveWeight";
import { weightView } from "./weightView";

export const logWeight: ToolDef = {
  name: "log_weight",
  display: "Weight",
  definition: {
    name: "log_weight",
    description:
      "The owner's body weight in pounds from a weigh-in, e.g. 'weighed in at 169', '168.4 this morning'. " +
      "Not for lifting weights or sets ('bench 155'), and not for food.",
    strict: true,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["weight_lb", "days_ago", "note", "confidence"],
      properties: {
        weight_lb: { type: "number", description: "The number the owner wrote, unchanged." },
        days_ago: daysAgo,
        note: { type: ["string", "null"], description: "Remark the owner added about this weigh-in, copied exactly from the message. Null if none." },
        confidence,
      },
    },
  },
  async check(input, ctx) {
    if (!typed(input.weight_lb, ctx.text)) return { status: "invalid", detail: "No weight found in the message." };
    const lb = input.weight_lb as number;
    const date = dateFor(input, ctx.today);
    const note = verbatim(input.note, ctx.text);
    const prev = await ctx.db.from("weights").select("weight_lb").is("deleted_at", null).lt("logical_date", date)
      .order("logical_date", { ascending: false }).limit(1);
    const previous = prev.data?.[0] ? Number(prev.data[0].weight_lb) : null;
    const fields: [string, string][] = [["Weight", `${lb} lb`], ["Date", fmtDay(date)]];
    if (note) fields.push(["Note", note]);
    return { status: "ready", resolved: { date, weight_lb: lb, note }, fields, warnings: weightWarnings(lb, previous) };
  },
  async commit(r, db) {
    const out = await saveWeight(db, { date: r.date, weight_lb: r.weight_lb, note: r.note }, "log_weight");
    if (!out) return { status: "failed" };
    if (out.status === "conflict" && out.existing) {
      const e = out.existing;
      return {
        status: "confirm",
        title: `Update ${fmtDay(String(r.date))} weight?`,
        changes: [{ field: "Weight", from: `${g(e.weight_lb)} lb`, to: `${g(r.weight_lb)} lb` }],
        tool: "update_weight",
        resolved: { id: String(e.id), date: r.date, weight_lb: r.weight_lb, note: r.note ?? (e.note as string | null) ?? null },
      };
    }
    const row = out.row!;
    return { status: "saved", label: `Weight ${num(row.weight_lb).toFixed(1)} lb, ${fmtDay(String(row.logical_date))}`, actionId: out.action_id ?? null, view: weightView(row) };
  },
};
