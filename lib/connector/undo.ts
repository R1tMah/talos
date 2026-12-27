// undo_last for the MCP connector (spec 5.4). It reverts through undo_action, the same
// database function chat's Undo button calls (lib/undo.ts): an insert is soft-deleted, an
// edit gets its earlier copy back, a row that changed since is a conflict and is left alone,
// and the undo is logged as its own action (so undoing that is a Redo).
//
// Scope: only writes to the data this connector deals in (weights, food, saved meals and foods,
// spending, Talos Improvements, reminders, applications, callbacks and their notes, LeetCode, notes on chess games)
// are touched or described, whoever made them (chat, the website or the connector). Anything
// else in the actions log, such as bank data, journals or settings, is never reverted or read out here.
// The one journal exception: an entry add_journal_entry wrote, undone by its receipt's action_id.
// "last" never picks a journal entry, and a journal entry is only ever described by its kind
// ("work journal entry"), never its text.
//
// "last" is the most recent in-scope entry in the actions log. If that entry is an undo, the
// last write was already undone and nothing more is reverted: asking twice never walks back
// into older writes. A priced food's spending row counts with its food: undoing the food
// takes the spending with it (the food_log_sync_spending trigger).

import { describeAction, mealsUsing, type ActionRow } from "@/lib/actionText";
import { HISTORY_ERASED_TEXT } from "@/lib/HISTORY_ERASED_TEXT";
import { historyErased } from "@/lib/historyErased";
import { WRITE_JOURNAL_ENTRY_TOOL } from "./customJournals";
import { ADD_JOURNAL_ENTRY_TOOL } from "./journal";
import type { ConnectorTool, ToolOutcome } from "./types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COLS = "id, tool, table_name, row_id, before, after, undone_at, created_at";

/**
 * Tables whose writes the connector may undo: the ones its tools write. Two of them hold rows
 * that aren't the connector's to touch, so a row there counts only when it's of the right
 * kind: notes only as Talos Improvements (never journals), and spending only when it wasn't
 * added from a bank transaction (finance_transaction_id).
 */
export const UNDO_TABLES = [
  "weights", "food_log", "saved_meals", "foods", "spending", "notes", "reminders", "application_reminders",
  // Recruiting, callback notes, LeetCode (the redo queue is a flag on leetcode_log).
  "applications", "callbacks", "callback_updates", "leetcode_log",
  "chess_notes",
] as const;
/** "last" reads the log newest first, a page at a time, until it finds an in-scope write. */
const PAGE = 50;
const MAX_PAGES = 40;
/** An action without its row snapshots: enough to decide scope. The aliased fields come out of the jsonb. */
const META = "id, tool, table_name, row_id, undone_at, created_at, food_log_id:after->>food_log_id, prior_id:before->>id, " +
  "note_kind:after->>kind, finance_id:after->>finance_transaction_id";

type Action = ActionRow & { row_id: string | null; undone_at: string | null; created_at: string };
type Meta = {
  id: string; tool: string; table_name: string; row_id: string | null; undone_at: string | null;
  food_log_id: string | null; prior_id: string | null; note_kind?: string | null; finance_id?: string | null;
};
type UndoOut = { status?: string; kind?: string; detail?: string; meals?: unknown; action?: ActionRow & { row_id?: string | null }; redo_id?: string | null };

const refused = (reason: string, code: string): ToolOutcome => ({ status: "refused", reason, code });

/**
 * One rule for both lookups: a single-row write to one of UNDO_TABLES, of the right kind there.
 * `byId`: a journal entry the connector wrote counts too, when asked for by its action_id.
 */
export function inScope(a: Meta, byId = false): boolean {
  if (!a.row_id || !(UNDO_TABLES as readonly string[]).includes(a.table_name)) return false;
  if (a.table_name === "notes") {
    return a.note_kind === "talos"
      || (byId && a.tool === ADD_JOURNAL_ENTRY_TOOL && (a.note_kind === "journal" || a.note_kind === "personal"))
      || (byId && a.tool === WRITE_JOURNAL_ENTRY_TOOL && a.note_kind === "custom");
  }
  if (a.table_name === "spending") return a.finance_id == null;
  return true;
}

export const undoLastTool: ConnectorTool = {
  name: "undo_last",
  title: "Undo last TALOS write",
  description:
    "Undo a TALOS write of the kind this connector makes (weight, food, saved meal or food, spending, Talos Improvement, reminder, application, callback or note, LeetCode or redo queue, chess game note), the same Undo as TALOS chat's button. " +
    "which: an action_id from a receipt (preferred), or 'last' for the most recent such write. " +
    "A journal entry add_journal_entry or write_journal_entry saved is undone only by its receipt's action_id: 'last' skips journals. " +
    "Works on entries logged from TALOS chat, the website or this connector. Undoing an undo is a redo. " +
    "Returns saved with a receipt, or refused with the reason (already undone, changed since, a saved food a saved meal uses, not a kind this connector undoes).",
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

    // Scope is decided on metadata alone (no row snapshots), so nothing outside it is ever read.
    const meta = () => db.from("actions").select(META);
    let picked: Meta;
    if (which === "last") {
      let found: Meta | undefined;
      for (let page = 0; page < MAX_PAGES && !found; page++) {
        const { data, error } = await meta().in("table_name", [...UNDO_TABLES]).order("created_at", { ascending: false })
          .range(page * PAGE, page * PAGE + PAGE - 1);
        if (error) throw new Error("couldn't read the actions log");
        const rows = (data ?? []) as unknown as Meta[];
        found = rows.find((a) => inScope(a));
        if (rows.length < PAGE) break;
      }
      if (!found) return refused("No write of a kind this connector undoes (weight, food, spending, Talos Improvement, reminder, application, callback, LeetCode, chess game note).", "nothing");
      picked = (await foodFor(found)) ?? found;
    } else {
      const { data, error } = await meta().eq("id", which).maybeSingle();
      if (error) throw new Error("couldn't read the actions log");
      if (!data) return refused("No write has that action_id.", "not_found");
      picked = data as unknown as Meta;
      // Out of scope: refused without reading or describing the row.
      if (!inScope(picked, true)) return refused("That write isn't a kind this connector undoes (weight, food, saved meal or food, spending, Talos Improvement, reminder, application, callback, LeetCode, chess game note), so it can't be undone from here. Undo it in TALOS.", "out_of_scope");
    }

    const full = await db.from("actions").select(COLS).eq("id", picked.id).single();
    if (full.error || !full.data) throw new Error("couldn't read the action");
    const target = full.data as unknown as Action;
    if (which === "last" && target.tool === "undo") return refused(`The last write was already undone (${describeAction(target)}).`, "already_undone");
    if (target.undone_at) return refused(`That write was already undone (${describeAction(target)}).`, "already_undone");
    if (historyErased(target)) return refused(HISTORY_ERASED_TEXT, "history_erased");

    // undo_action doesn't check that bringing a weight back would leave two live weights on one day
    // (undo 164, log 166, redo 164). Refuse that here instead of writing it.
    const back = target.table_name === "weights" ? (target.before as Record<string, unknown> | null) : null;
    if (back && back.deleted_at == null && typeof back.logical_date === "string") {
      const other = await db.from("weights").select("id").eq("logical_date", back.logical_date).is("deleted_at", null).neq("id", String(target.row_id)).limit(1);
      if (other.error) throw new Error("couldn't read weights");
      if (other.data?.length) {
        return refused(`Another weight is already logged for ${back.logical_date}, so ${describeAction(target)} wasn't reversed and nothing was changed.`, "conflict");
      }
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
        // A saved food a live saved meal lists as an ingredient stays (undo_action refuses it, as delete_food does).
        if (out.detail === "food_in_meal") {
          return refused(`${mealsUsing(out.meals)}, so ${describeAction(target)} wasn't reversed and nothing was changed.`, "food_in_meal");
        }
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
    async function foodFor(a: Meta): Promise<Meta | null> {
      if (a.table_name !== "spending" || a.tool === "undo" || a.prior_id != null || !a.food_log_id) return null;
      const { data, error } = await meta().eq("table_name", "food_log").eq("row_id", a.food_log_id).is("before", null).is("undone_at", null)
        .order("created_at", { ascending: false }).limit(1);
      if (error) throw new Error("couldn't read the actions log");
      return ((data ?? []) as unknown as Meta[])[0] ?? null;
    }
  },
};
