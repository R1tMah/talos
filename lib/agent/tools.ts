// The tool registry: one entry per tool, defining what the model sees, the checks
// code runs on what it proposes, and how a checked proposal is committed.
//
// The model only picks a tool and copies what the owner wrote. Everything here is
// code: name resolution against the database, range checks, verbatim guards, the
// write (through the same database functions the tabs use), and the card text.

import type Anthropic from "@anthropic-ai/sdk";
import { sealForUser } from "@/lib/privateJournals/sealForUser";
import { isEnvelope } from "@/lib/privateJournals/isEnvelope";
import { PRIVATE_KINDS } from "@/lib/privateJournals/PRIVATE_KINDS";
import { PRIVATE_ENTRY } from "@/lib/privateJournals/PRIVATE_ENTRY";
import { EOD_UNAVAILABLE } from "@/lib/EOD_UNAVAILABLE";
import { journalReceiptLabel } from "./journalReceiptLabel";
import type { Resolved } from "./tools/Resolved";
import type { ToolDef } from "./tools/ToolDef";
import { addEvent } from "./tools/calendar/addEvent";
import { confidence } from "./tools/confidence";
import { addExperience } from "./tools/experiences/addExperience";
import { completeExperience } from "./tools/experiences/completeExperience";
import { applyFoodUpdate } from "./tools/food/applyFoodUpdate";
import { logFood } from "./tools/food/logFood";
import { logFoodEstimate } from "./tools/food/logFoodEstimate";
import { logSavedMeal } from "./tools/food/logSavedMeal";
import { saveFood } from "./tools/food/saveFood";
import { saveMeal } from "./tools/food/saveMeal";
import { updateMeal } from "./tools/food/updateMeal";
import { importLiftoff } from "./tools/health/importLiftoff";
import { logRun } from "./tools/health/logRun";
import { logWeight } from "./tools/health/logWeight";
import { updateWeight } from "./tools/health/updateWeight";
import { logLeetcode } from "./tools/leetcode/logLeetcode";
import { addNote } from "./tools/notes/addNote";
import { num } from "./tools/num";
import { portfolioAddCard } from "./tools/portfolio/portfolioAddCard";
import { portfolioAddProject } from "./tools/portfolio/portfolioAddProject";
import { portfolioSetHidden } from "./tools/portfolio/portfolioSetHidden";
import { portfolioSetMonth } from "./tools/portfolio/portfolioSetMonth";
import { addApplication } from "./tools/recruiting/addApplication";
import { applyApplicationUpdate } from "./tools/recruiting/applyApplicationUpdate";
import { logCallback } from "./tools/recruiting/logCallback";
import { planApplication } from "./tools/recruiting/planApplication";
import { updateApplication } from "./tools/recruiting/updateApplication";
import { addLongTermReminder } from "./tools/reminders/addLongTermReminder";
import { addReminder } from "./tools/reminders/addReminder";
import { rpc } from "./tools/rpc";
import { addSubscription } from "./tools/spending/addSubscription";
import { cancelSubscription } from "./tools/spending/cancelSubscription";
import { logSavedSpend } from "./tools/spending/logSavedSpend";
import { logSpending } from "./tools/spending/logSpending";

// ---- End of day (EOD) ------------------------------------------------------------------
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

const saveEod: ToolDef = {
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

// ---- Recommendations & Experiences ------------------------------------------------------

const WRITE_TOOLS = [
  "log_weight", "log_saved_meal", "log_food", "log_food_estimate", "log_leetcode", "add_note",
  "save_meal", "save_food", "add_application", "plan_application", "update_application", "log_callback", "log_run", "add_reminder", "add_long_term_reminder", "add_event",
  "portfolio_add_project", "portfolio_set_timeline_month", "portfolio_add_card", "portfolio_set_hidden",
  "add_subscription", "cancel_subscription", "log_spending", "log_saved_spend", "add_experience", "complete_experience",
] as const;

/** Returned when nothing fits confidently. Its candidates become the "Where does this go?" options. */
export const NO_MATCH: Anthropic.Tool = {
  name: "no_match",
  description:
    "Use when no tool clearly fits, or you'd be guessing. List up to 3 plausible readings, most likely first, " +
    "each with the arguments that tool would take as a JSON string.",
  strict: true,
  input_schema: {
    type: "object",
    additionalProperties: false,
    required: ["candidates"],
    properties: {
      candidates: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["tool", "args_json", "confidence"],
          properties: {
            tool: { type: "string", enum: [...WRITE_TOOLS] },
            args_json: { type: "string", description: "That tool's arguments as a JSON object." },
            confidence,
          },
        },
      },
    },
  },
};

export const TOOLS: Record<string, ToolDef> = Object.fromEntries(
  [
    addReminder, addLongTermReminder, importLiftoff, addEvent, portfolioAddProject, portfolioSetMonth, portfolioAddCard, portfolioSetHidden,
    logWeight, updateWeight, logRun, logSavedMeal, logFood, logFoodEstimate, logLeetcode, addNote,
    saveMeal, updateMeal, saveFood, applyFoodUpdate, addApplication, planApplication, updateApplication, applyApplicationUpdate, logCallback,
    addSubscription, cancelSubscription, logSpending, logSavedSpend, saveEod, addExperience, completeExperience,
  ].map((t) => [t.name, t]),
);

/**
 * The model's tool list, in a fixed order so the request prefix stays identical.
 * Strict tools together may declare at most 16 nullable/union fields (an API limit);
 * check this when adding a strict tool.
 */
export const MODEL_TOOLS: Anthropic.Tool[] = [...WRITE_TOOLS.map((n) => TOOLS[n].definition!), NO_MATCH];
