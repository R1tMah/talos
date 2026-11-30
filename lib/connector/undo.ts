// undo_last for the MCP connector (spec 5.4). It reverts through undo_action, the same
// database function chat's Undo button calls (lib/undo.ts): an insert is soft-deleted, an
// edit gets its earlier copy back, a row that changed since is a conflict and is left alone,
// and the undo is logged as its own action (so undoing that is a Redo).
//
// Scope: only writes to the data this connector deals in (weights and food) are touched or
// described, whoever made them (chat, the website or the connector). Anything else in the
// actions log, such as bank data, journals or settings, is never reverted or read out here.
//
// "last" is the most recent in-scope entry in the actions log. If that entry is an undo, the
// last write was already undone and nothing more is reverted: asking twice never walks back
// into older writes. A priced food's spending row counts with its food: undoing the food
// takes the spending with it (the food_log_sync_spending trigger).

import { describeAction, type ActionRow } from "@/lib/actionText";
import type { ConnectorTool, ToolOutcome } from "./types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COLS = "id, tool, table_name, row_id, before, after, undone_at, created_at";

/** Tables whose writes the connector may undo. spending only when the row belongs to a food (food_log_id). */
export const UNDO_TABLES = ["weights", "food_log", "saved_meals", "foods"] as const;
/** How many recent in-table actions "last" looks through for an in-scope one. */
const LOOKBACK = 50;

type Action = ActionRow & { row_id: string | null; undone_at: string | null; created_at: string };
type UndoOut = { status?: string; kind?: string; action?: ActionRow & { row_id?: string | null }; redo_id?: string | null };

const refused = (reason: string, code: string): ToolOutcome => ({ status: "refused", reason, code });

const foodOf = (a: Action) => {
  const id = ((a.after ?? a.before) as Record<string, unknown> | null)?.food_log_id;
  return typeof id === "string" ? id : null;
};

/** One rule for both lookups: a single-row write to a weight or food table, or a food's spending row. */
export function inScope(a: Action): boolean {
  if (!a.row_id) return false;
  if ((UNDO_TABLES as readonly string[]).includes(a.table_name)) return true;
  return a.table_name === "spending" && foodOf(a) != null;
}

export const undoLastTool: ConnectorTool = {
  name: "undo_last",
  title: "Undo last TALOS write",
  description:
    "Undo a weight or food write in TALOS, the same Undo as TALOS chat's button. which: an action_id from a receipt (preferred), or 'last' for the most recent weight or food write. " +
    "Works on entries logged from TALOS chat, the website or this connector. Undoing an undo is a redo. " +
    "Returns saved with a receipt, or refused with the reason (already undone, changed since, not a weight or food write).",
  annotations: { readOnlyHint: false, destructiveHint: true },
  inputSchema: {
    type: "object",
    additionalProperties: false,
    required: ["source_text"],
    properties: {
      which: { type: "string", description: "An action_id from a receipt, or 'last'. Defaults to 'last'." },
      source_text: { type: "string", description: "The owner's message, copied exactly." },
    },
  },

  async run(db, input) {
    const text = input.source_text;
    if (typeof text !== "string" || !text.trim()) return refused("source_text (the owner's exact words) is required.", "invalid_input");
    const which = input.which == null || input.which === "" ? "last" : input.which;
    if (typeof which !== "string" || (which !== "last" && !UUID.test(which))) return refused("which must be 'last' or an action_id from a receipt.", "invalid_input");

    const actions = () => db.from("actions").select(COLS);
    let target: Action;
    if (which === "last") {
      const { data, error } = await actions().in("table_name", [...UNDO_TABLES, "spending"]).order("created_at", { ascending: false }).limit(LOOKBACK);
      if (error) throw new Error("couldn't read the actions log");
      const last = ((data as Action[] | null) ?? []).find(inScope);
      if (!last) return refused("No weight or food write to undo.", "nothing");
      if (last.tool === "undo" || last.undone_at) return refused(`The last write was already undone (${describeAction(last)}).`, "already_undone");
      target = (await foodFor(last)) ?? last;
    } else {
      const { data, error } = await actions().eq("id", which).maybeSingle();
      if (error) throw new Error("couldn't read the actions log");
      if (!data) return refused("No write has that action_id.", "not_found");
      target = data as Action;
      // Out of scope: refused without describing the row.
      if (!inScope(target)) return refused("That write isn't a weight or food entry, so it can't be undone from here. Undo it in TALOS.", "out_of_scope");
      if (target.undone_at) return refused(`That write was already undone (${describeAction(target)}).`, "already_undone");
    }

    const { data, error } = await db.rpc("undo_action", { p_action_id: target.id });
    const out = data as UndoOut | null;
    if (error || !out) throw new Error("undo_action failed");
    switch (out.status) {
      case "done": {
        const a = out.action ?? target;
        const row = (a.after ?? a.before) as Record<string, unknown> | null;
        return {
          status: "saved",
          receipt: {
            summary: `${out.kind === "redo" ? "Redid" : "Undid"}: ${describeAction(a)}.`,
            table: a.table_name,
            row_id: String(target.row_id),
            logical_date: typeof row?.logical_date === "string" ? row.logical_date : null,
            // Undoing this undo (a Redo) uses this id. A redo has none to offer.
            action_id: out.redo_id ?? null,
            undid_action_id: target.id,
            kind: out.kind === "redo" ? "redo" : "undo",
          },
        };
      }
      case "conflict":
        return refused(`That entry changed after it was logged (${describeAction(target)}), so it wasn't undone and nothing was changed.`, "conflict");
      case "not_found":
        return refused(`That write was already undone (${describeAction(target)}).`, "already_undone");
      case "unsupported":
        return refused(`That write (${describeAction(target)}) can't be undone.`, "unsupported");
      case "nothing":
        return refused("Nothing to undo.", "nothing");
      default:
        throw new Error(`undo_action returned ${out.status}`);
    }

    /** A spending row logged with a food: undo the food's insert, which takes the spending with it. */
    async function foodFor(a: Action): Promise<Action | null> {
      const foodId = a.table_name === "spending" && !a.before ? foodOf(a) : null;
      if (!foodId) return null;
      const { data } = await actions().eq("table_name", "food_log").eq("row_id", foodId).is("before", null).is("undone_at", null)
        .order("created_at", { ascending: false }).limit(1);
      return (data as Action[] | null)?.[0] ?? null;
    }
  },
};
