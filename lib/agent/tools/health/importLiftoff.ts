import type { Json } from "@/lib/database.types";
import { fmtDay } from "@/lib/date";
import { sessionKey } from "@/lib/liftoff";
import { parseWorkoutCsv } from "@/lib/parseWorkoutCsv";
import { workoutImportSummary } from "@/lib/workoutImportSummary";
import type { RpcOut } from "../RpcOut";
import type { ToolDef } from "../ToolDef";

/**
 * A Liftoff or Hevy CSV pasted into chat (routed here by its header line, never by the model).
 * Code parses and checks every cell; any bad line stops the whole import and is named.
 * Always asks first, saying how many workouts it adds and how many it replaces.
 */
export const importLiftoff: ToolDef = {
  name: "import_liftoff",
  display: "Lifts import",
  confirm: { title: "Import these workouts?", action: "Import" },
  async check(_input, ctx) {
    const parsed = parseWorkoutCsv(ctx.text);
    const { sets, errors } = parsed;
    if (errors.length) {
      const more = errors.length > 5 ? ` (and ${errors.length - 5} more)` : "";
      return { status: "invalid", detail: `Nothing was imported. ${errors.slice(0, 5).join(" ")}${more}` };
    }
    const starts = [...new Set(sets.map(sessionKey))];
    const { data: existing } = await ctx.db.from("workout_log").select("started").is("deleted_at", null).in("started", starts);
    const replaced = new Set((existing ?? []).map((e) => e.started)).size;
    const sum = workoutImportSummary(parsed, replaced, fmtDay);
    const fields: [string, string][] = [["Workouts", String(sum.workouts)], ["Sets", String(sets.length)], ["Dates", sum.dates]];
    if (replaced) fields.push(["Replaces", `${replaced} already imported`]);
    const summary = sum.text;
    return { status: "ready", resolved: { sets: sets as unknown as Json }, fields, warnings: [summary] };
  },
  async commit(r, db) {
    // Called directly (not through rpc()) so a database error comes back with its message.
    const { data, error } = await (db.rpc as unknown as (f: string, a: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>)(
      "import_liftoff", { p_sets: r.sets, p_tool: "import_liftoff" },
    );
    if (error) return { status: "failed", detail: `Nothing was imported: ${error.message}` };
    const out = data as (RpcOut & { sessions?: number; replaced?: number; sets?: number; detail?: string }) | null;
    if (out?.status !== "saved") return { status: "failed", detail: out?.detail };
    const n = Number(out.sessions ?? 0);
    return {
      status: "saved",
      label: `Lifts: ${n} ${n === 1 ? "workout" : "workouts"}, ${out.sets} sets${out.replaced ? ` (${out.replaced} replaced)` : ""}`,
      actionId: null,
    };
  },
};
