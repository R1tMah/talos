import { sealForUser } from "@/lib/privateJournals/sealForUser";
import { isEnvelope } from "@/lib/privateJournals/isEnvelope";
import { PRIVATE_KINDS } from "@/lib/privateJournals/PRIVATE_KINDS";
import { PRIVATE_ENTRY } from "@/lib/privateJournals/PRIVATE_ENTRY";
import { EOD_UNAVAILABLE } from "@/lib/EOD_UNAVAILABLE";
import { journalReceiptLabel } from "../../journalReceiptLabel";
// A cycle (tools.ts lists this tool), safe because TOOLS is read only at commit time. Import
// this tool through tools.ts, never directly: starting the cycle here would build TOOLS too early.
import { TOOLS } from "../../tools";
import type { Resolved } from "../Resolved";
import type { ToolDef } from "../ToolDef";
import { num } from "../num";
import { rpc } from "../rpc";

// Never offered to the model: /api/eod builds the proposal from the owner's answers, and
// "Save EOD" commits it here, every entry in one database transaction (save_eod).

const NOTE_LABEL: Record<string, string> = { journal: "Work journal", personal: "Personal journal", uncategorized: "Uncategorized", custom: "Custom journal", content: "Content idea", talos: "Talos improvement" };
const clip = (s: string) => (s.length > 60 ? `${s.slice(0, 60)}…` : s);
type EodSaved = { status?: string; saved?: { table: string; row: Record<string, unknown>; action_id: string | null }[] };

/** A journal entry is labelled by where it went and its day, never its words: the card is kept in Chat history. */
const eodLabel = (x: NonNullable<EodSaved["saved"]>[number], date: string) => {
  if (x.table === "notes" && PRIVATE_KINDS.includes(String(x.row.kind))) return journalReceiptLabel(NOTE_LABEL[String(x.row.kind)] ?? "Journal", String(x.row.logical_date ?? date));
  if (x.table === "notes") return `${NOTE_LABEL[String(x.row.kind)] ?? "Note"}: ${isEnvelope(x.row.body) ? PRIVATE_ENTRY : clip(String(x.row.body))}`;
  if (x.table === "reminders") return `Done: ${clip(String(x.row.body))}`;
  if (x.table === "eod_answers") return `${clip(String(x.row.prompt))}: ${clip(String(x.row.body))}`;
  return `Spent $${num(x.row.amount).toFixed(2)}, ${String(x.row.what)} (${String(x.row.category)})`;
};

export const saveEod: ToolDef = {
  name: "save_eod",
  display: "End of day",
  // The reminders ticked on the card ("done": comma-separated ids). Only ones the card
  // offered count, so a request can't complete some other reminder.
  fill(r, values) {
    const offered = new Set(((r.reminders ?? []) as { id: string }[]).map((x) => x.id));
    const done = String(values.done ?? "").split(",").map((s) => s.trim()).filter((id) => offered.has(id));
    return { ...r, done: [...new Set(done)] };
  },
  // Journals, notes, spending, own-log answers and ticked reminders: one transaction. Tab
  // entries (a run, a weigh-in) follow, each through that tab's own tool (Commit.then).
  async commit(r, db) {
    // The owner's alone for now: a proposal made before that, or by hand, saves nothing for anyone else.
    const owner = await db.rpc("is_owner");
    if (owner.error || owner.data !== true) return { status: "failed", detail: EOD_UNAVAILABLE };
    // Estimates are never silently committed inside Save EOD; they get their own confirm card.
    const then = ((r.entries ?? []) as { tool: string; resolved: Resolved }[]).filter((e) => TOOLS[e.tool] && e.tool !== "log_food_estimate");
    const own = [r.notes, r.spending, r.answers, r.done].some((x) => Array.isArray(x) && x.length > 0);
    if (!own) {
      if (!then.length) return { status: "failed", detail: "Nothing to save: no entries and no reminders ticked." };
      return { status: "saved", label: `End of day: ${then.length} ${then.length === 1 ? "entry" : "entries"}`, actionId: null, then };
    }
    const notes = await Promise.all(((r.notes ?? []) as { kind: unknown; body: unknown }[]).map(async (n) =>
      typeof n.body === "string" ? { ...n, body: await sealForUser(db, n.kind, n.body) } : n));
    const out = (await rpc(db, "save_eod", {
      p_date: r.date, p_notes: notes, p_spending: r.spending ?? [], p_done: r.done ?? [], p_answers: r.answers ?? [], p_tool: "eod",
    })) as EodSaved | null;
    if (out?.status === "empty") return { status: "failed", detail: "Nothing to save: no entries and no reminders ticked." };
    if (out?.status !== "saved" || !out.saved?.length) return { status: "failed", detail: "Nothing was saved. Try again." };
    const cards = out.saved.map((x) => ({ label: eodLabel(x, String(r.date)), actionId: x.action_id ?? null }));
    return { status: "saved", label: cards[0].label, actionId: cards[0].actionId, also: cards.slice(1), ...(then.length ? { then } : {}) };
  },
};
