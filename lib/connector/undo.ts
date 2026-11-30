// undo_last for the MCP connector (spec 5.4). It reverts through undo_action, the same
// database function chat's Undo button calls (lib/undo.ts): an insert is soft-deleted, an
// edit gets its earlier copy back, a row that changed since is a conflict and is left alone,
// and the undo is logged as its own action (so undoing that is a Redo).
//
// "last" is the most recent entry in the actions log, whoever wrote it. If that entry is an
// undo, the last write was already undone and nothing more is reverted: asking twice never
// walks back into older writes. Two writes the same call made together (a priced food and
// its spending row) count as one: the spending row goes with its food row.

import { describeAction, type ActionRow } from "@/lib/actionText";
import type { ConnectorTool, ToolOutcome } from "./types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COLS = "id, tool, table_name, row_id, before, after, undone_at, created_at";

type Action = ActionRow & { row_id: string | null; undone_at: string | null; created_at: string };
type UndoOut = { status?: string; kind?: string; action?: ActionRow & { row_id?: string | null }; redo_id?: string | null };

const refused = (reason: string, code: string): ToolOutcome => ({ status: "refused", reason, code });

export const undoLastTool: ConnectorTool = {
  name: "undo_last",
  title: "Undo last TALOS write",
  description:
    "Undo a write in TALOS, the same Undo as TALOS chat's button. which: an action_id from a receipt (preferred), or 'last' for the most recent write. " +
    "Works on entries logged from TALOS chat, the website or this connector. Undoing an undo is a redo. " +
    "Returns saved with a receipt, or refused with the reason (already undone, changed since, can't be undone).",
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
      const { data, error } = await actions().order("created_at", { ascending: false }).limit(1);
      if (error) throw new Error("couldn't read the actions log");
      const last = (data as Action[] | null)?.[0];
      if (!last) return refused("Nothing to undo.", "nothing");
      if (last.tool === "undo" || last.undone_at) return refused(`The last write was already undone (${describeAction(last)}).`, "already_undone");
      target = (await foodFor(last)) ?? last;
    } else {
      const { data, error } = await actions().eq("id", which).maybeSingle();
      if (error) throw new Error("couldn't read the actions log");
      if (!data) return refused("No write has that action_id.", "not_found");
      target = data as Action;
      if (target.undone_at) return refused(`That write was already undone (${describeAction(target)}).`, "already_undone");
    }
    if (!target.row_id) return refused(`That write (${describeAction(target)}) changed several rows, so it can't be undone here.`, "unsupported");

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

    /** A spending row logged with a food (spending.food_log_id): undo the food, which takes the spending with it. */
    async function foodFor(a: Action): Promise<Action | null> {
      const foodId = a.table_name === "spending" && !a.before ? (a.after as Record<string, unknown> | null)?.food_log_id : null;
      if (typeof foodId !== "string") return null;
      const { data } = await actions().eq("table_name", "food_log").eq("row_id", foodId).is("before", null).is("undone_at", null)
        .order("created_at", { ascending: false }).limit(1);
      return (data as Action[] | null)?.[0] ?? null;
    }
  },
};
