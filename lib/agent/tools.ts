// The tool registry: one entry per tool, defining what the model sees, the checks
// code runs on what it proposes, and how a checked proposal is committed.
//
// The model only picks a tool and copies what the owner wrote. Everything here is
// code: name resolution against the database, range checks, verbatim guards, the
// write (through the same database functions the tabs use), and the card text.

import type Anthropic from "@anthropic-ai/sdk";
import type { Database, Json } from "@/lib/database.types";
import { addDays, daysBetween, fmtDay } from "@/lib/date";
import type { Change } from "@/lib/types";
import { parseDuration } from "@/lib/duration";
import { leetcodeWarnings } from "@/lib/validate";
import type { MissingField } from "./cards";
import { closest } from "./fuzzy";
import { matchTitle } from "./lcMatch";
import { DEFAULT_EXPERIENCE_ROWS } from "@/lib/experiences";
import { appliedStatus, DEFAULT_STATUS_ROWS, statusOf } from "@/lib/applicationStatuses";
import { liveMatch, liveNames } from "@/lib/ownerLists";
import { normalizeCapture } from "@/lib/capture/normalizeCapture";
import { readCaptureDuplicates } from "@/lib/capture/readCaptureDuplicates";
import { sealForUser } from "@/lib/privateJournals/sealForUser";
import { isEnvelope } from "@/lib/privateJournals/isEnvelope";
import { PRIVATE_KINDS } from "@/lib/privateJournals/PRIVATE_KINDS";
import { PRIVATE_ENTRY } from "@/lib/privateJournals/PRIVATE_ENTRY";
import { EOD_UNAVAILABLE } from "@/lib/EOD_UNAVAILABLE";
import type { SavedView } from "./SavedView";
import { journalReceiptLabel } from "./journalReceiptLabel";
import { JOURNAL_HINT } from "./JOURNAL_HINT";
import type { Check } from "./tools/Check";
import type { Commit } from "./tools/Commit";
import type { Ctx } from "./tools/Ctx";
import type { Db } from "./tools/Db";
import type { Resolved } from "./tools/Resolved";
import type { RpcOut } from "./tools/RpcOut";
import type { ToolDef } from "./tools/ToolDef";
import { confidence } from "./tools/confidence";
import { dateFor } from "./tools/dateFor";
import { daysAgo } from "./tools/daysAgo";
import { applyFoodUpdate } from "./tools/food/applyFoodUpdate";
import { logFood } from "./tools/food/logFood";
import { logFoodEstimate } from "./tools/food/logFoodEstimate";
import { logSavedMeal } from "./tools/food/logSavedMeal";
import { saveFood } from "./tools/food/saveFood";
import { saveMeal } from "./tools/food/saveMeal";
import { updateMeal } from "./tools/food/updateMeal";
import { g } from "./tools/g";
import { importLiftoff } from "./tools/health/importLiftoff";
import { logRun } from "./tools/health/logRun";
import { logWeight } from "./tools/health/logWeight";
import { updateWeight } from "./tools/health/updateWeight";
import { num } from "./tools/num";
import { rpc } from "./tools/rpc";
import { addSubscription } from "./tools/spending/addSubscription";
import { cancelSubscription } from "./tools/spending/cancelSubscription";
import { logSavedSpend } from "./tools/spending/logSavedSpend";
import { logSpending } from "./tools/spending/logSpending";
import { typed } from "./tools/typed";
import { verbatim } from "./tools/verbatim";

// ---- Helpers ---------------------------------------------------------------------

/** "28:14" -> 28.23, "1:02:05" -> 62.08, "1h 13m" -> 73, "20 minutes" -> 20. Null when unreadable. */
export function parseMinutes(t: string | null): number | null {
  const secs = t ? parseDuration(t) : null;
  return secs == null ? null : Math.round((secs / 60) * 100) / 100;
}

// ---- Notes and reminders writes ----------------------------------------------------------
// Shared with the Claude connector (lib/connector/notes.ts, reminders.ts). The text is saved as given.

/**
 * A note of one kind (content, journal, personal, talos, or custom with journalId). A journal
 * entry is sealed to the user's public key when they have private journals on (sealForUser).
 * Throws when it can't tell whether to seal.
 */
export const saveNote = async (db: Db, a: { kind: unknown; date: unknown; body: unknown; journalId?: string | null }, tool: string) =>
  rpc(db, "add_note", {
    p_kind: a.kind, p_date: a.date, p_body: typeof a.body === "string" ? await sealForUser(db, a.kind, a.body) : a.body, p_tool: tool,
    ...(a.journalId ? { p_journal_id: a.journalId } : {}),
  });

/** A general reminder. `surface` is its "show from" day (a long-term reminder); left out, it's an ordinary one. */
export const saveReminder = (db: Db, a: { body: unknown; due: unknown; date: unknown; surface?: unknown }, tool: string) =>
  rpc(db, "add_reminder", {
    p_body: a.body, p_due: a.due, p_date: a.date, ...(a.surface !== undefined ? { p_surface: a.surface } : {}), p_tool: tool,
  });

/** A "To apply" entry. { status: "conflict" } when the same company and position is already open. */
export const saveApplicationReminder = (db: Db, a: { company: unknown; position: unknown; date: unknown }, tool: string) =>
  rpc(db, "add_application_reminder", { p_company: a.company, p_position: a.position, p_date: a.date, p_tool: tool });

// Saved cards' views (lib/agent/SavedView.ts), from the stored rows.

const applicationView = (row: Record<string, unknown>): SavedView => ({
  title: "Application saved", value: `${row.company} — ${row.position}`, detail: String(row.status), date: String(row.applied_date),
  ...(row.id != null ? { recordId: String(row.id) } : {}),
});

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

// ---- Food library lookups ------------------------------------------------------------

const logLeetcode: ToolDef = {
  name: "log_leetcode",
  display: "LeetCode",
  definition: {
    name: "log_leetcode",
    description:
      "A LeetCode problem the owner attempted, e.g. 'Koko eating bananas 10 minutes', 'did coin change, failed'. " +
      "Leave fields null when the owner didn't say them.",
    // Not strict: strict tools share a 16-nullable-field budget. Code re-checks every argument.
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["title", "time_text", "hints", "result", "redo", "notes", "difficulty", "topic", "days_ago", "confidence"],
      properties: {
        title: { type: ["string", "null"], description: "Problem name as the owner wrote it. Null if they didn't name one." },
        time_text: { type: ["string", "null"], description: "The time exactly as written, e.g. '10:00', '25 minutes'. Null if none." },
        hints: { anyOf: [{ type: "string", enum: ["none", "small", "multiple"] }, { type: "null" }], description: "'no hints' = none; one or two small hints = small; a few or more = multiple." },
        result: {
          anyOf: [{ type: "string", enum: ["solved", "optimal", "suboptimal", "failed"] }, { type: "null" }],
          description: "Only from the owner's words: solved/completed/done/got it = solved; optimal only if they say optimal; " +
            "unoptimal/not optimal = suboptimal; failed/gave up/looked at the answer = failed.",
        },
        redo: { type: ["boolean", "null"], description: "True only if the owner says to redo it or put it in the redo queue." },
        notes: { type: ["string", "null"], description: "Any remark beyond the facts above, copied exactly from the message. Null if none." },
        difficulty: { anyOf: [{ type: "string", enum: ["easy", "medium", "hard"] }, { type: "null" }], description: "Only used if the problem isn't in the catalog." },
        topic: { type: ["string", "null"], description: "Only used if the problem isn't in the catalog." },
        days_ago: daysAgo,
        confidence,
      },
    },
  },
  async check(input, ctx) {
    const title = String(input.title ?? "").trim();
    const timeText = verbatim(input.time_text, ctx.text);
    const minutes = parseMinutes(timeText);
    const date = dateFor(input, ctx.today);
    // Not a strict tool, so enum values are checked here; anything else counts as not said.
    const oneOf = (v: unknown, allowed: string[]) => (typeof v === "string" && allowed.includes(v) ? v : null);
    const base = {
      date, minutes,
      hints: oneOf(input.hints, ["none", "small", "multiple"]),
      result: oneOf(input.result, ["solved", "optimal", "suboptimal", "failed"]),
      redo: input.redo === true,
      notes: verbatim(input.notes, ctx.text),
      difficulty: oneOf(input.difficulty, ["easy", "medium", "hard"]),
      topic: typeof input.topic === "string" && input.topic.trim() ? input.topic.trim() : null,
    };
    // No name ("leetcode problem"): ask for it rather than fail.
    if (!title) return { status: "missing", resolved: { ...base, title: null }, title: "LeetCode", missing: [{ name: "title", label: "Problem", type: "text" }] };
    const { data: hits } = await ctx.db.rpc("lc_lookup", { p_title: title });
    const fieldsFor = (t: string, d: string | null): [string, string][] => {
      const f: [string, string][] = [["Problem", t]];
      if (d) f.push(["Level", d]);
      if (minutes != null) f.push(["Minutes", g(minutes)]);
      if (base.result) f.push(["Result", base.result]);
      if (base.hints) f.push(["Hints", base.hints]);
      return f;
    };
    if (hits && hits.length > 1) {
      return { status: "ambiguous", options: hits.slice(0, 3).map((h) => ({ resolved: { ...base, title: h.title }, fields: fieldsFor(h.title, h.difficulty) })) };
    }
    let known: { title: string; difficulty: string | null } | undefined = hits?.[0];
    if (!known) {
      // Not an exact title or alias: match by words ("encode decode string" -> Encode and Decode Strings).
      const { data: catalog } = await ctx.db.from("lc_catalog").select("title, aliases, difficulty");
      const m = matchTitle(title, catalog ?? []);
      if (m.kind === "match") known = m.entry;
      if (m.kind === "options") {
        // Close but not certain: the owner picks. Picking a catalog problem saves their wording as an alias;
        // the last option keeps the name exactly as typed.
        const said = verbatim(input.title, ctx.text)?.trim() ?? title;
        return {
          status: "ambiguous",
          title: "Did you mean…",
          options: [
            ...m.entries.slice(0, 2).map((e) => ({ resolved: { ...base, title: e.title, alias: said } as Resolved, fields: fieldsFor(e.title, e.difficulty) })),
            { resolved: { ...base, title }, fields: [["Problem", `${title} (as typed)`], ...fieldsFor(title, base.difficulty).slice(1)] as [string, string][] },
          ],
        };
      }
    }
    return {
      status: "ready",
      resolved: { ...base, title: known?.title ?? title },
      fields: fieldsFor(known?.title ?? title, known?.difficulty ?? base.difficulty),
      warnings: leetcodeWarnings(minutes),
    };
  },
  fill(r, values) {
    const t = String(values.title ?? "").trim();
    return t ? { ...r, title: t } : "Problem is required.";
  },
  async commit(r, db) {
    const out = await saveLeetcode(db, {
      date: r.date, title: r.title, minutes: r.minutes, hints: r.hints, result: r.result, redo: r.redo,
      notes: r.notes, difficulty: r.difficulty, topic: r.topic,
    }, "log_leetcode");
    if (out?.status !== "saved" || !out.row) return { status: "failed", detail: out?.status === "ambiguous" ? "That name matches more than one problem." : undefined };
    const row = out.row;
    const bits = [row.difficulty, row.minutes != null ? `${g(row.minutes)} min` : null, row.result].filter(Boolean);
    const saved: Commit = {
      status: "saved", label: `LeetCode: ${row.title}${bits.length ? ` (${bits.join(", ")})` : ""}`, actionId: out.action_id ?? null,
      view: { title: "LeetCode saved", value: String(row.title), ...(bits.length ? { detail: bits.join(" · ") } : {}) },
    };
    // Picked from "Did you mean": remember the owner's wording for that problem.
    if (typeof r.alias === "string" && r.alias && row.catalog_id) {
      const added = await rpc(db, "lc_add_alias", { p_title: row.title, p_alias: r.alias });
      if (added?.status === "saved") saved.also = [{ label: `"${r.alias}" will match ${row.title} next time`, actionId: null }];
    }
    return saved;
  },
};

// "content idea: ...", "talos: ..." labels. Everything after is saved byte for byte. The separator
// is required, so a message that only starts with the word keeps it.
const NOTE_PREFIX = /^\s*(?:content ideas?|content|add to talos|talos improvements?|talos idea|talos)\s*[:\-–—]\s*/i;

/** What a journal entry's receipt calls its journal. */
const JOURNAL_NAMES: Record<string, string> = { journal: "Work journal", personal: "Personal journal", uncategorized: "Uncategorized" };

const addNote: ToolDef = {
  name: "add_note",
  display: "Note",
  definition: {
    name: "add_note",
    description:
      "A content idea or an idea for this app (Talos), e.g. 'content idea: day in the life', 'add to talos: a watch tab'. " +
      "Never a journal or diary entry: those aren't yours to file. " +
      "Copy the note's words exactly; don't rewrite, shorten or fix them.",
    strict: true,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["kind", "text", "confidence"],
      properties: {
        kind: { type: "string", enum: ["content", "talos"], description: "content = an idea for content to make; talos = an idea, fix or feature for this app (Talos)." },
        text: { type: ["string", "null"], description: "The note's words copied exactly from the message, without a 'content idea:' label. Null if the whole message is the note." },
        confidence,
      },
    },
  },
  // Content and Talos ideas only. Journal entries are routed by code before any model call
  // (lib/agent/journalRoute.ts) and committed straight from there, so a model's reading that
  // names a journal is refused here.
  async check(input, ctx): Promise<Check> {
    if (input.kind !== "content" && input.kind !== "talos") return { status: "invalid", detail: JOURNAL_HINT };
    const kind = input.kind;
    // The owner's own words: the model's span if it appears verbatim in the message
    // (needed when the note shares a message with other items), else the whole
    // message minus a leading label.
    const span = verbatim(input.text, ctx.text);
    const m = ctx.text.match(NOTE_PREFIX);
    const body = span ?? (m ? ctx.text.slice(m[0].length) : ctx.text);
    if (!body.trim()) return { status: "invalid", detail: "The note is empty." };
    return {
      status: "ready",
      resolved: { kind, date: ctx.today, body },
      fields: [["Kind", kind === "talos" ? "Talos improvement" : "Content idea"], ["Text", body]],
      warnings: [],
    };
  },
  async commit(r, db) {
    const journalId = typeof r.journal_id === "string" ? r.journal_id : null;
    // saveNote seals a journal entry for an account with private journals on.
    const out = await saveNote(db, { kind: r.kind, date: r.date, body: r.body, journalId }, "add_note");
    if (out?.status !== "saved") return { status: "failed" };
    const kind = String(r.kind);
    if (PRIVATE_KINDS.includes(kind)) {
      // Names where it went and the day, never the words, for every account.
      const label = kind === "custom" && typeof r.journal_name === "string" ? r.journal_name : JOURNAL_NAMES[kind] ?? "Journal";
      const date = String(out.row?.logical_date ?? r.date);
      const actionId = out.action_id ?? null;
      return {
        status: "saved",
        label: journalReceiptLabel(label, date),
        actionId,
        journal: {
          status: "saved", destination: { key: kind === "custom" ? journalId ?? "custom" : kind, label }, date, actionId,
          noteId: out.row?.id != null ? String(out.row.id) : null,
        },
      };
    }
    const body = String(r.body);
    return { status: "saved", label: `${kind === "talos" ? "Talos improvement" : "Content idea"}: ${body.length > 60 ? `${body.slice(0, 60)}…` : body}`, actionId: out.action_id ?? null };
  },
};

// ---- Job search ----------------------------------------------------------------------

// Only these columns: chat never reads an application's job description (see appsFor).
export type AppRow = Pick<Database["public"]["Tables"]["applications"]["Row"], "id" | "company" | "position" | "applied_date" | "status" | "resume_name" | "created_at" | "deleted_at">;
const appFields = (a: Pick<AppRow, "position" | "applied_date" | "status">): [string, string][] => [
  ["Position", a.position], ["Applied", fmtDay(a.applied_date)], ["Status", a.status],
];

/**
 * A company's live applications, newest applied first: the company matched by name,
 * ignoring case. Shared with the Claude connector (lib/connector/recruiting.ts), which
 * needs the read error as well. Named columns: chat never reads job descriptions.
 */
export function companyApps(db: Db, company: string) {
  return db.from("applications").select("id, company, position, applied_date, status, resume_name, created_at, deleted_at")
    .is("deleted_at", null).ilike("company", company.trim())
    .order("applied_date", { ascending: false });
}

async function appsFor(db: Db, company: string) {
  const { data } = await companyApps(db, company);
  return data ?? [];
}

// ---- Shared job-search writes ----------------------------------------------------------
// The database calls chat's application, callback and LeetCode tools make, shared with the
// Claude connector (lib/connector/recruiting.ts, leetcode.ts). `tool` is what the actions
// log records as the writer ("add_application" for chat, "mcp:add_application" for the connector).

export type ApplicationWrite = { company: Json; position: Json; applied_date: Json; status: Json };

/** save_application: a new application row. */
export const saveApplication = (db: Db, a: ApplicationWrite, tool: string) =>
  rpc(db, "save_application", {
    p_company: a.company, p_position: a.position, p_applied_date: a.applied_date, p_status: a.status, p_tool: tool,
  });

/** apply_application_reminder: checks a "to apply" entry off by recording its application. not_found when it closed meanwhile. */
export const applyReminder = (db: Db, a: { id: Json; date: Json }, tool: string) =>
  rpc(db, "apply_application_reminder", { p_id: a.id, p_date: a.date, p_tool: tool });

/**
 * update_application: replaces an application's fields, logged as an edit. The resume name is
 * no longer collected, but the function overwrites it, so callers pass the row's current one.
 */
export const writeApplicationUpdate = (db: Db, a: ApplicationWrite & { id: Json; resume_name: Json }, tool: string) =>
  rpc(db, "update_application", {
    p_id: a.id, p_company: a.company, p_position: a.position, p_applied_date: a.applied_date, p_status: a.status,
    p_resume_name: a.resume_name ?? null, p_tool: tool,
  });

/** log_callback: an OA, interview or recruiter call. Its result says whether the company has an application. */
export const saveCallback = (
  db: Db, a: { date: Json; company: Json; kind: Json; score: Json; outcome: Json; debrief: Json }, tool: string,
) =>
  rpc(db, "log_callback", {
    p_date: a.date, p_company: a.company, p_kind: a.kind, p_score: a.score, p_outcome: a.outcome, p_debrief: a.debrief, p_tool: tool,
  }) as Promise<(RpcOut & { has_application?: boolean }) | null>;

/** log_leetcode: one attempt, resolved against the catalog by the database (ambiguous when the name matches several). */
export const saveLeetcode = (
  db: Db,
  a: { date: Json; title: Json; minutes: Json; hints: Json; result: Json; redo: Json; notes: Json; difficulty: Json; topic: Json },
  tool: string,
) =>
  rpc(db, "log_leetcode", {
    p_date: a.date, p_title: a.title, p_minutes: a.minutes, p_hints: a.hints, p_result: a.result, p_redo: a.redo,
    p_notes: a.notes, p_difficulty: a.difficulty, p_topic: a.topic, p_inferred: true, p_tool: tool,
  });

export const roleWords = (s: string) => s.toLowerCase().split(/[^a-z0-9+#]+/).filter((w) => w && !["the", "one", "role", "position", "job", "for", "at"].includes(w));

/**
 * Which of a company's applications the owner means. A named role keeps the ones whose
 * position has every word of it (by prefix: "ml" ~ "ML Engineer", "swe" ~ "SWE Intern");
 * a status change prefers ones not already in that status. Never narrows to nothing.
 */
/** True when a position has every word of the named role, by prefix ("ml" ~ "ML Engineer"). A role with no words matches everything. */
export function roleMatches(position: string, which: string): boolean {
  const pos = roleWords(position);
  return roleWords(which).every((w) => pos.some((p) => p.startsWith(w) || w.startsWith(p)));
}

/** True when a position is exactly the named role, word for word (filler like "role" and "the" aside). */
export function sameRole(position: string, which: string): boolean {
  return roleWords(position).join(" ") === roleWords(which).join(" ");
}

export function narrowApps<T extends Pick<AppRow, "position" | "status">>(apps: T[], which: string | null, status: string | null): T[] {
  let out = apps;
  const words = which ? roleWords(which) : [];
  if (words.length) {
    const hit = out.filter((a) => roleMatches(a.position, which!));
    // "SWE" means the SWE application over "SWE II, AI/ML" when both exist.
    const exact = hit.filter((a) => sameRole(a.position, which!));
    if (exact.length) out = exact;
    else if (hit.length) out = hit;
  }
  if (status && out.length > 1) {
    const open = out.filter((a) => a.status !== status);
    if (open.length) out = open;
  }
  return out;
}

/** The fields a new application still needs, asked for rather than defaulted. */
function missingAppFields(r: Resolved, statuses: string[] = []): MissingField[] {
  const m: MissingField[] = [];
  if (!r.position) m.push({ name: "position", label: "Role", type: "text" });
  if (!r.applied_date) m.push({ name: "applied_date", label: "Date applied", type: "date" });
  if (!r.status) m.push({ name: "status", label: "Status", type: "select", options: statuses });
  return m;
}

/**
 * The capture contract's check (normalizeCapture) on what Chat would save: the same
 * "Organization is required." / 300-character rules as every other path. A role not given yet
 * is checked when it's filled in.
 */
function captureError(company: string, role: string | null): string | null {
  const n = normalizeCapture({ employer: company, role: role ?? "-" }, "chat");
  return n.ok ? null : n.error;
}

const nameList = (ms: { company: string; position: string }[]) => ms.map((m) => `${m.company} · ${m.position}`).join("; ");

/**
 * Contract §3 for a new application: the same employer and role already in Applications is a
 * warning the owner taps through, never a merge. A to-apply match isn't one: it's the entry the
 * save checks off. A failed read asks too, so it never saves as if there were no duplicate.
 */
async function applicationDuplicateWarnings(db: Db, employer: string, role: string): Promise<string[]> {
  const found = await readCaptureDuplicates(db, { employer, role, url: "" });
  if (!found) return ["Couldn't check Applications for a duplicate. Save anyway?"];
  const apps = found.filter((m) => m.kind === "application");
  return apps.length ? [`You may already have this one in Applications: ${nameList(apps)}. Save another?`] : [];
}

/** The same for a to-apply entry: one already on the list is the question. */
async function toApplyDuplicateWarnings(db: Db, employer: string, role: string): Promise<string[]> {
  const found = await readCaptureDuplicates(db, { employer, role, url: "" });
  if (!found) return ["Couldn't check your to-apply list for a duplicate. Save anyway?"];
  const open = found.filter((m) => m.kind === "reminder");
  return open.length ? [`Already on your to-apply list: ${nameList(open)}.`] : [];
}

const addApplication: ToolDef = {
  name: "add_application",
  display: "Application",
  definition: {
    name: "add_application",
    description:
      "A job application already sent, in the past tense: 'applied to City Hospital for the night nurse role today', 'just applied at Ramp'. Fill only what the owner said; code asks for the rest. " +
      "'Apply to X' (not yet applied) is plan_application. " +
      "Not for status changes on an existing application, and not for OAs or interviews.",
    // Not strict: strict tools share a 16-nullable-field budget. Code re-checks every argument.
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["company", "position", "applied_days_ago", "status", "confidence"],
      properties: {
        company: { type: "string" },
        position: { type: ["string", "null"], description: "Role as the owner wrote it. Null if not said." },
        applied_days_ago: { type: ["integer", "null"], description: "0 if the owner said today, 1 for yesterday, and so on. Null if they didn't say when." },
        status: { type: ["string", "null"], description: "Only if the owner said one. Null otherwise." },
        confidence,
      },
    },
  },
  async check(input, ctx) {
    const company = String(input.company ?? "").trim();
    if (!company) return { status: "invalid", detail: "No company named." };
    const role = typeof input.position === "string" && input.position.trim() ? input.position.trim() : null;
    const bad = captureError(company, role);
    if (bad) return { status: "invalid", detail: bad };
    const days = input.applied_days_ago;
    const statuses = ctx.statuses ?? DEFAULT_STATUS_ROWS;
    const resolved: Resolved = {
      company,
      // A role not named is asked for on the card (no profession is assumed); a status not named is Applied.
      position: role,
      // No day named means today; "yesterday", "3 days ago" etc. come through as applied_days_ago.
      applied_date: typeof days === "number" && Number.isInteger(days) && days >= 0 && days <= 365 ? addDays(ctx.today, -days) : ctx.today,
      // A status that isn't one of the owner's is asked for, from their list.
      status: typeof input.status === "string" && input.status.trim() ? statusOf(input.status, statuses) : appliedStatus(statuses),
      // Their name for Applied: only an application recorded as applied checks a "to apply" entry off.
      applied_status: appliedStatus(statuses),
    };
    // Applying to something on the "to apply" list checks that reminder off instead of adding a
    // second row. Looked up as soon as the position is known; used only if the status is Applied
    // (which may still be filled in on the missing-fields card).
    if (resolved.position) resolved.reminder_id = (await reminderFor(ctx.db, company, String(resolved.position)))?.id ?? null;
    const missing = missingAppFields(resolved, liveNames(statuses));
    if (missing.length) return { status: "missing", resolved, title: `Application: ${company}`, missing };
    const fields: [string, string][] = [["Company", company], ...appFields(resolved as unknown as AppRow)];
    if (resolved.reminder_id && resolved.status === resolved.applied_status) fields.push(["Reminder", "checked off"]);
    return { status: "ready", resolved, fields, warnings: await applicationDuplicateWarnings(ctx.db, company, String(resolved.position)) };
  },
  fill(r, values) {
    const out = { ...r };
    for (const k of ["position", "applied_date", "status"] as const) {
      if (out[k]) continue;
      const v = String(values[k] ?? "").trim();
      if (!v) return "Fill in role, date and status.";
      if (k === "applied_date" && !/^\d{4}-\d{2}-\d{2}$/.test(v)) return "Date must be a date.";
      out[k] = v;
    }
    return captureError(String(out.company ?? ""), String(out.position)) ?? out;
  },
  async commit(r, db) {
    if (missingAppFields(r).some((m) => !m.optional)) return { status: "failed", detail: "Role, date and status are required." };
    const bad = captureError(String(r.company ?? ""), String(r.position));
    if (bad) return { status: "failed", detail: bad };
    // A card made before statuses were the owner's has no applied_status: Applied, as then.
    if (typeof r.reminder_id === "string" && r.status === (r.applied_status ?? "Applied")) {
      const done = await applyReminder(db, { id: r.reminder_id, date: r.applied_date }, "add_application");
      if (done?.status === "saved" && done.row) {
        const row = done.row;
        return { status: "saved", label: `Application: ${row.company}, ${row.position} (${row.status}, ${fmtDay(String(row.applied_date))})`, actionId: done.action_id ?? null, view: applicationView(row) };
      }
      // The reminder was closed meanwhile: fall through and record it normally.
    }
    const out = await saveApplication(db, {
      company: r.company, position: r.position, applied_date: r.applied_date, status: r.status,
    }, "add_application");
    if (out?.status !== "saved" || !out.row) return { status: "failed" };
    const row = out.row;
    return { status: "saved", label: `Application: ${row.company}, ${row.position} (${row.status}, ${fmtDay(String(row.applied_date))})`, actionId: out.action_id ?? null, view: applicationView(row) };
  },
};

/** The open "to apply" entry for a company and role (both by name, ignoring case), if any. */
export async function reminderFor(db: Db, company: string, position: string) {
  const { data } = await db.from("open_application_reminders").select("id, company, position").ilike("company", company.trim()).ilike("position", position.trim());
  return data?.[0] ?? null;
}

const planApplication: ToolDef = {
  name: "plan_application",
  display: "To apply",
  definition: {
    name: "plan_application",
    description:
      "A job the owner wants to apply to but hasn't yet: 'apply to Ramp for the analyst role', 'need to apply to Lincoln High for the teaching job', " +
      "'remind me to apply to Figma', 'saw a posting for a pharmacist at Walgreens, apply later'. Not add_reminder. Not for applications already sent ('applied to', that's add_application).",
    // Not strict: strict tools share a 16-nullable-field budget. Code re-checks every argument.
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["company", "position", "confidence"],
      properties: {
        company: { type: "string" },
        position: { type: ["string", "null"], description: "Role as the owner wrote it. Null if not said." },
        confidence,
      },
    },
  },
  async check(input, ctx) {
    const company = String(input.company ?? "").trim();
    if (!company) return { status: "invalid", detail: "No company named." };
    const position = typeof input.position === "string" && input.position.trim() ? input.position.trim() : null;
    const bad = captureError(company, position);
    if (bad) return { status: "invalid", detail: bad };
    const resolved: Resolved = { company, position, date: ctx.today };
    // A role not named is asked for: no profession is assumed.
    if (!position) return { status: "missing", resolved, title: `Reminder: apply to ${company}`, missing: [{ name: "position", label: "Role", type: "text" }] };
    // Applying to the same role again is normal, so a past application is a field, not a warning.
    const applied = (await appsFor(ctx.db, company)).filter((a) => a.position.toLowerCase() === position.toLowerCase());
    const fields: [string, string][] = [["Apply to", company], ["Role", position]];
    if (applied.length) fields.push(["Last applied", fmtDay(applied[0].applied_date)]);
    return { status: "ready", resolved, fields, warnings: await toApplyDuplicateWarnings(ctx.db, company, position) };
  },
  fill(r, values) {
    const v = String(values.position ?? "").trim();
    if (!v) return "Role is required.";
    return captureError(String(r.company ?? ""), v) ?? { ...r, position: v };
  },
  async commit(r, db) {
    const bad = captureError(String(r.company ?? ""), String(r.position ?? ""));
    if (bad) return { status: "failed", detail: bad };
    const out = await saveApplicationReminder(db, { company: r.company, position: r.position, date: r.date }, "plan_application");
    if (out?.status === "conflict") return { status: "failed", detail: `${r.company} ${r.position} is already on your list.` };
    if (out?.status !== "saved" || !out.row) return { status: "failed" };
    return { status: "saved", label: `To apply: ${out.row.company}, ${out.row.position}`, actionId: out.action_id ?? null };
  },
};

const updateApplication: ToolDef = {
  name: "update_application",
  display: "Application update",
  definition: {
    name: "update_application",
    description:
      "A change to an existing application, usually its status, e.g. 'Roblox rejected', 'Stripe moved to OA stage'. " +
      "Not for new applications, and not for logging an OA or interview itself.",
    // Not strict: strict tools share a 16-nullable-field budget. Code re-checks every argument.
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["company", "which", "status", "position", "confidence"],
      properties: {
        company: { type: "string" },
        which: {
          type: ["string", "null"],
          description: "Which of the company's applications, when the owner names its role or team, e.g. 'Google ML rejected' -> 'ML'. Null if not said.",
        },
        status: { type: ["string", "null"], description: "New status, in the owner's word (e.g. 'rejected'). Null if unchanged." },
        position: { type: ["string", "null"], description: "New position, only if the owner is changing it. Null otherwise." },
        confidence,
      },
    },
  },
  async check(input, ctx) {
    const company = String(input.company ?? "").trim();
    const apps = company ? await appsFor(ctx.db, company) : [];
    if (!apps.length) return { status: "invalid", detail: `No application for ${company || "that company"}.` };
    const statuses = ctx.statuses ?? DEFAULT_STATUS_ROWS;
    const status = statusOf(input.status, statuses);
    if (input.status != null && String(input.status).trim() && !status) {
      return { status: "invalid", detail: `"${String(input.status).trim()}" isn't one of your statuses (${liveNames(statuses).join(", ")}). Add it in Applications first.` };
    }
    const position = typeof input.position === "string" && input.position.trim() ? input.position.trim() : null;
    if (!status && !position) return { status: "invalid", detail: "Nothing to change." };
    const toOption = (a: AppRow) => ({
      resolved: {
        id: a.id, company: a.company, applied_date: a.applied_date,
        position: position ?? a.position, status: status ?? a.status, resume_name: a.resume_name,
        before: { position: a.position, status: a.status },
      } as Resolved,
      fields: [["Company", a.company], ...appFields(a), ...(status ? [["New status", status] as [string, string]] : [])] as [string, string][],
    });
    // Several applications at one company (e.g. Google): narrow by the role the owner named, then
    // by status (a "rejected" goes to one that isn't rejected yet). Still several: the owner picks.
    const candidates = narrowApps(apps, verbatim(input.which, ctx.text), status);
    if (candidates.length > 1) return { status: "ambiguous", options: candidates.slice(0, 3).map(toOption) };
    return { status: "ready", ...toOption(candidates[0]), warnings: [] };
  },
  async commit(r) {
    const b = r.before as { position: string; status: string };
    const changes: Change[] = [];
    if (r.status !== b.status) changes.push({ field: "Status", from: b.status, to: String(r.status) });
    if (r.position !== b.position) changes.push({ field: "Position", from: b.position, to: String(r.position) });
    if (!changes.length) return { status: "failed", detail: "Nothing changes." };
    // Edits are always confirmed, whatever the confidence.
    return { status: "confirm", title: `Update ${r.company} application?`, changes, tool: "apply_application_update", resolved: r };
  },
};

/** Only reachable from the confirm card above. */
const applyApplicationUpdate: ToolDef = {
  name: "apply_application_update",
  display: "Application update",
  async commit(r, db) {
    const out = await writeApplicationUpdate(db, {
      id: r.id, company: r.company, position: r.position, applied_date: r.applied_date, status: r.status, resume_name: r.resume_name,
    }, "update_application");
    if (out?.status !== "saved" || !out.row) return { status: "failed" };
    return {
      status: "saved", label: `${out.row.company} application: ${out.row.status}`, actionId: out.action_id ?? null,
      view: { title: "Application updated", value: `${out.row.company} — ${out.row.position}`, detail: `Status: ${out.row.status}`, ...(out.row.id != null ? { recordId: String(out.row.id) } : {}) },
    };
  },
};

const logCallback: ToolDef = {
  name: "log_callback",
  display: "Callback",
  definition: {
    name: "log_callback",
    description:
      "An OA, interview or recruiter call with a company, e.g. 'TikTok OA 508/600', 'Stripe onsite went okay'. " +
      "Any reflection on how it went is the debrief: copy it exactly, never rewrite, shorten or soften it. " +
      "Not for application status changes ('Roblox rejected').",
    strict: true,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["company", "kind", "score", "outcome", "debrief", "days_ago", "confidence"],
      properties: {
        company: { type: "string" },
        kind: { type: "string", enum: ["OA", "Interview", "Recruiter"], description: "OA = online assessment (CodeSignal, HackerRank). Recruiter = recruiter call." },
        score: { anyOf: [{ type: "string" }, { type: "null" }], description: "Score exactly as written, e.g. '508/600'. Null if none." },
        outcome: { anyOf: [{ type: "string" }, { type: "null" }], description: "Only if the owner states one (e.g. 'rejected', 'moved on'). Null otherwise." },
        debrief: { anyOf: [{ type: "string" }, { type: "null" }], description: "The owner's own words about how it went, copied exactly. Null if none." },
        days_ago: daysAgo,
        confidence,
      },
    },
  },
  async check(input, ctx) {
    const company = String(input.company ?? "").trim();
    if (!company) return { status: "invalid", detail: "No company named." };
    const kind = ["OA", "Interview", "Recruiter"].includes(String(input.kind)) ? String(input.kind) : "Interview";
    // The debrief is the owner's own words: the model's span if it's verbatim, else the
    // whole message, so nothing they wrote is ever reworded or lost.
    const debrief = input.debrief == null ? null : (verbatim(input.debrief, ctx.text) ?? ctx.text);
    const outcome = typeof input.outcome === "string" && input.outcome.trim() ? input.outcome.trim() : null;
    const date = dateFor(input, ctx.today);
    const resolved: Resolved = { date, company, kind, score: verbatim(input.score, ctx.text), outcome, debrief };
    const fields: [string, string][] = [["Company", company], ["Type", kind], ["Date", fmtDay(date)]];
    if (resolved.score) fields.push(["Score", String(resolved.score)]);
    if (outcome) fields.push(["Outcome", outcome]);
    return { status: "ready", resolved, fields, warnings: [] };
  },
  async commit(r, db) {
    const out = await saveCallback(db, {
      date: r.date, company: r.company, kind: r.kind, score: r.score, outcome: r.outcome, debrief: r.debrief,
    }, "log_callback");
    if (out?.status !== "saved" || !out.row) return { status: "failed" };
    const row = out.row;
    const saved: Commit = {
      status: "saved",
      label: `${row.company} ${row.kind}${row.score ? ` ${row.score}` : ""}, ${fmtDay(String(row.logical_date))}`,
      actionId: out.action_id ?? null,
      view: { title: "Callback saved", value: `${row.company} ${row.kind}`, detail: [row.score, fmtDay(String(row.logical_date))].filter(Boolean).join(" · ") },
    };
    // No application for this company: offer to add one. Nothing is created automatically.
    if ((out as { has_application?: boolean }).has_application === false) {
      const draft: Resolved = { company: String(row.company), position: null, applied_date: null, status: null };
      saved.offer = { tool: "add_application", resolved: draft, title: `No application for ${row.company} yet. Add one?`, missing: missingAppFields(draft) };
    }
    return saved;
  },
};

// ---- General reminders -----------------------------------------------------------------

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTH_NAMES = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** "YYYY-MM-DD" when that day exists (no Feb 30), else null. */
function realDate(y: number, mo: number, d: number): string | null {
  const dt = new Date(y, mo - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** `n` calendar months on, clamped to the month's last day (Jan 31 + 1 month = Feb 28). */
function addMonths(s: string, n: number): string {
  const [y, mo, d] = s.split("-").map(Number);
  const first = new Date(y, mo - 1 + n, 1);
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  return realDate(first.getFullYear(), first.getMonth() + 1, Math.min(d, last))!;
}

/**
 * A due date from the owner's own words, worked out by code (the model never computes
 * dates): "today", "tomorrow", "in 3 days", "friday" (the next one), "11/1", "Nov 1".
 * Anything else is null, never a guess.
 */
export function dueFrom(text: string | null, today: string): string | null {
  const t = (text ?? "").trim().toLowerCase();
  if (!t) return null;
  if (/\btoday\b|\btonight\b/.test(t)) return today;
  if (/\btomorrow\b/.test(t)) return addDays(today, 1);
  let m = t.match(/\bin\s+(\d+)\s+days?\b/);
  if (m) return addDays(today, Number(m[1]));
  m = t.match(/\bin\s+(\d+)\s+weeks?\b/);
  if (m) return addDays(today, 7 * Number(m[1]));
  // Far-off dates, for long-term reminders: "in 6 months", "in 2 years", "2027-03-01",
  // "3/1/2027", "Mar 1, 2027", "March 2027" (the 1st). A day that doesn't exist is null.
  m = t.match(/\bin\s+(\d+)\s+(months?|years?)\b/);
  if (m) return addMonths(today, Number(m[1]) * (m[2].startsWith("y") ? 12 : 1));
  m = t.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (m) return realDate(Number(m[1]), Number(m[2]), Number(m[3]));
  m = t.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})\b/);
  if (m) return realDate(Number(m[3].length === 2 ? `20${m[3]}` : m[3]), Number(m[1]), Number(m[2]));
  m = t.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/);
  if (m) return realDate(Number(m[3]), MONTH_NAMES.indexOf(m[1]) + 1, Number(m[2]));
  m = t.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?,?\s+(\d{4})\b/);
  if (m) return realDate(Number(m[2]), MONTH_NAMES.indexOf(m[1]) + 1, 1);
  const wd = WEEKDAYS.findIndex((d) => new RegExp(`\\b${d.slice(0, 3)}(${d.slice(3)})?\\b`).test(t));
  if (wd >= 0) {
    const now = new Date(`${today}T12:00:00`).getDay();
    return addDays(today, ((wd - now + 7) % 7) || 7);
  }
  const year = Number(today.slice(0, 4));
  const iso = (mo: number, d: number) => {
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    const date = `${year}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    // A date already past this year means next year's.
    return date < today ? `${year + 1}${date.slice(4)}` : date;
  };
  m = t.match(/\b(\d{1,2})\/(\d{1,2})\b/);
  if (m) return iso(Number(m[1]), Number(m[2]));
  m = t.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})\b/);
  if (m) return iso(MONTH_NAMES.indexOf(m[1]) + 1, Number(m[2]));
  return null;
}

// "remind me to ...", "reminder: ..." prefixes. Everything after is the owner's text.
const REMIND_PREFIX = /^\s*(?:remind\s+me\s+(?:to\s+)?|reminder\s*[:\-–—]?\s*|don'?t\s+forget\s+(?:to\s+)?)/i;

// ---- Lifts: a pasted Liftoff or Hevy export ------------------------------------------------

const addReminder: ToolDef = {
  name: "add_reminder",
  display: "Reminder",
  definition: {
    name: "add_reminder",
    description:
      "Something the owner wants to be reminded of, e.g. 'remind me to call the landlord', 'renew passport by Nov 1'. " +
      "Never for job applications: 'apply to X' is plan_application and 'applied to X' is add_application. Not for logging something already done. " +
      "Not for a 'long term reminder' (add_long_term_reminder).",
    // Not strict: strict tools share a 16-nullable-field budget. Code re-checks every argument.
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["text", "due_text", "confidence"],
      properties: {
        text: { type: "string", description: "What to remember, copied exactly from the message, without 'remind me to' and without the due date." },
        due_text: { type: ["string", "null"], description: "The due date exactly as the owner wrote it ('tomorrow', 'friday', 'Nov 1'). Null if none." },
        confidence,
      },
    },
  },
  async check(input, ctx) {
    // The owner's own words: the model's span if it appears verbatim, else the message
    // minus a leading "remind me to".
    const m = ctx.text.match(REMIND_PREFIX);
    const body = verbatim(input.text, ctx.text) ?? (m ? ctx.text.slice(m[0].length) : ctx.text);
    if (!body.trim()) return { status: "invalid", detail: "The reminder is empty." };
    const dueText = verbatim(input.due_text, ctx.text);
    const due = dueFrom(dueText, ctx.today);
    const fields: [string, string][] = [["Reminder", body]];
    if (due) fields.push(["Due", fmtDay(due)]);
    else if (dueText) fields.push(["Due", `"${dueText}" (not read as a date)`]);
    return { status: "ready", resolved: { body, due, date: ctx.today }, fields, warnings: [] };
  },
  async commit(r, db) {
    const out = await saveReminder(db, { body: r.body, due: r.due, date: r.date }, "add_reminder");
    if (out?.status !== "saved" || !out.row) return { status: "failed" };
    const body = String(out.row.body);
    const short = body.length > 60 ? `${body.slice(0, 60)}…` : body;
    return {
      status: "saved", label: `Reminder: ${short}${out.row.due_date ? `, due ${fmtDay(String(out.row.due_date))}` : ""}`, actionId: out.action_id ?? null,
      view: { title: "Reminder saved", value: body, ...(out.row.due_date ? { detail: `Due ${fmtDay(String(out.row.due_date))}` } : {}) },
    };
  },
};

// "add a long term reminder to ...", "long-term reminder: ...". Everything after is the owner's text.
export const LONG_TERM_PREFIX = /^\s*(?:(?:please\s+)?(?:add|set|make|create)\s+)?(?:an?\s+)?long[\s-]?term\s+reminders?\s*(?:to\s+|for\s+|[:\-–—]\s*)?/i;
/** The phrase that names the tool outright, anywhere in the message. */
export const LONG_TERM_NAMED = /\blong[\s-]?term\s+reminders?\b/i;

/** "Mar 3", or "Mar 3, 2028" when it's not this year: long-term dates can be years out. */
const fmtFar = (d: string, today: string) => (d.slice(0, 4) === today.slice(0, 4) ? fmtDay(d) : `${fmtDay(d)}, ${d.slice(0, 4)}`);

const addLongTermReminder: ToolDef = {
  name: "add_long_term_reminder",
  display: "Long-term reminder",
  definition: {
    name: "add_long_term_reminder",
    description:
      "A long-term reminder: something to remember months out, kept on its own tab until the day the owner wants it shown. " +
      "Always when the message says 'long term reminder' ('add a long term reminder to renew my passport, show it Feb 1, due Mar 15'). " +
      "show_text is when it should start showing up ('show it Feb 1', 'surface in 6 months', 'starting March 2027'); due_text is the deadline ('due', 'by').",
    // Not strict: strict tools share a 16-nullable-field budget. Code re-checks every argument.
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["text", "show_text", "due_text", "confidence"],
      properties: {
        text: { type: "string", description: "What to remember, copied exactly from the message, without 'add a long term reminder to' and without the dates." },
        show_text: { type: ["string", "null"], description: "When it should start showing, exactly as the owner wrote it ('Feb 1', 'in 6 months'). Null if not said." },
        due_text: { type: ["string", "null"], description: "The due date exactly as the owner wrote it. Null if none." },
        confidence,
      },
    },
  },
  async check(input, ctx) {
    // The owner's own words: the model's span if it appears verbatim, else the message
    // minus a leading "add a long term reminder to".
    const m = ctx.text.match(LONG_TERM_PREFIX);
    const body = verbatim(input.text, ctx.text) ?? (m ? ctx.text.slice(m[0].length) : ctx.text);
    if (!body.trim()) return { status: "invalid", detail: "The reminder is empty." };
    const showText = verbatim(input.show_text, ctx.text);
    const dueText = verbatim(input.due_text, ctx.text);
    const surface = dueFrom(showText, ctx.today);
    const due = dueFrom(dueText, ctx.today);
    if (dueText && !due) return { status: "invalid", detail: `Couldn't read the due date ("${dueText}"). Say a date, like "Mar 15, 2027".` };
    if (surface && due && surface > due) return { status: "invalid", detail: `It would show up (${fmtFar(surface, ctx.today)}) after it's due (${fmtFar(due, ctx.today)}).` };
    const resolved: Resolved = { body, surface, due, date: ctx.today };
    if (!surface) {
      return {
        status: "missing", resolved,
        title: `Long-term reminder: ${body.length > 40 ? `${body.slice(0, 40)}…` : body}`,
        missing: [{ name: "surface", label: showText ? `Show on TALOS from ("${showText}")` : "Show on TALOS from", type: "date" }],
      };
    }
    const fields: [string, string][] = [["Reminder", body], ["Shows on TALOS", fmtFar(surface, ctx.today)]];
    if (due) fields.push(["Due", fmtFar(due, ctx.today)]);
    return { status: "ready", resolved, fields, warnings: [] };
  },
  fill(r, values) {
    const v = String(values.surface ?? "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return "Pick the day it should show up on TALOS.";
    if (r.due && v > String(r.due)) return "It should show up on or before the due date.";
    return { ...r, surface: v };
  },
  async commit(r, db) {
    const out = await saveReminder(db, { body: r.body, due: r.due, date: r.date, surface: r.surface }, "add_long_term_reminder");
    if (out?.status !== "saved" || !out.row) return { status: "failed" };
    const body = String(out.row.body);
    const short = body.length > 60 ? `${body.slice(0, 60)}…` : body;
    return { status: "saved", label: `Long-term reminder: ${short}, shows ${fmtFar(String(r.surface), String(r.date))}`, actionId: out.action_id ?? null };
  },
};

// ---- Google Calendar -------------------------------------------------------------------

/**
 * A clock time from the owner's words: "3pm", "3:30 pm", "15:00", "noon", "midnight".
 * A bare hour ("at 3") takes `meridiem` if given (from the other end of "3-4pm"), else null:
 * code doesn't guess between 3 AM and 3 PM.
 */
export function clockFrom(text: string | null, meridiem?: "am" | "pm" | null): string | null {
  const t = (text ?? "").trim().toLowerCase();
  if (!t) return null;
  if (/\bnoon\b/.test(t)) return "12:00";
  if (/\bmidnight\b/.test(t)) return "00:00";
  const m = t.match(/\b(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?|a|p)?\b/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  const mer = m[3] ? (m[3].startsWith("a") ? "am" : "pm") : meridiem ?? null;
  if (min > 59) return null;
  if (mer) {
    if (h < 1 || h > 12) return null;
    h = (h % 12) + (mer === "pm" ? 12 : 0);
  } else if (!(h === 0 || (h >= 13 && h <= 23))) {
    return null; // "3" or "9:30" with no am/pm: ask rather than guess. "15:00" and "0:30" are clear.
  }
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

/** A clock time as written: exact minutes when unambiguous ("3pm", "15:00", "noon"), or a bare 1–12 hour. */
type Parsed = { fixed: true; mins: number } | { fixed: false; h: number; m: number };

function parseClock(text: string | null): Parsed | null {
  const exact = clockFrom(text);
  if (exact) return { fixed: true, mins: Number(exact.slice(0, 2)) * 60 + Number(exact.slice(3)) };
  const m = (text ?? "").trim().match(/\b(\d{1,2})(?::(\d{2}))?\b/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  return h >= 1 && h <= 12 && min <= 59 ? { fixed: false, h, m: min } : null;
}

const options = (p: Parsed) => (p.fixed ? [p.mins] : [(p.h % 12) * 60 + p.m, (p.h % 12) * 60 + p.m + 720]);
const after = (from: number, to: number) => (to - from + 1440) % 1440; // minutes forward, across midnight
const hhmmOf = (mins: number) => `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;

/**
 * Start and end times ("HH:MM") from the owner's words, inferring am/pm when it isn't
 * written, because the event is always confirmed before it's saved. In order:
 *   1. written am/pm, 24-hour times, noon/midnight;
 *   2. the other end of a range: the start is whichever reading ends soonest before the
 *      end ("7-9pm" = 7 PM, "11-1pm" = 11 AM), the end whichever comes soonest after the start;
 *   3. the model's am/pm hint, when the message made it clear ("dinner at 7"). In a range it
 *      decides the end, and the start is whichever reading ends soonest before it ("11:30 to 3",
 *      pm = 11:30 AM–3 PM). A bare 12 under a hint is always noon;
 *   4. today: the next time that clock reading comes round (from 90 minutes ago, so an event
 *      that just started still counts): "1:15" said at 12:54 = 1:15 PM;
 *   5. otherwise waking hours: 7–11 = AM, 12–6 = PM.
 * A written time that isn't a time at all comes back in `bad`.
 */
export function resolveTimes(
  startText: string | null,
  endText: string | null,
  opts: { hint?: "am" | "pm" | null; today?: boolean; clock?: string } = {},
): { start: string | null; end: string | null; bad: ("start" | "end")[] } {
  const s = parseClock(startText);
  const e = parseClock(endText);
  const bad: ("start" | "end")[] = [];
  if (startText?.trim() && !s) bad.push("start");
  if (endText?.trim() && !e) bad.push("end");

  const hinted = (p: Parsed) => (p.fixed ? p.mins : p.h === 12 ? options(p)[1] : options(p)[opts.hint === "am" ? 0 : 1]);
  const alone = (p: Parsed): number => {
    if (p.fixed) return p.mins;
    const [am, pm] = options(p);
    if (opts.hint) return hinted(p);
    if (opts.today && opts.clock && /^\d{2}:\d{2}$/.test(opts.clock)) {
      const from = Number(opts.clock.slice(0, 2)) * 60 + Number(opts.clock.slice(3)) - 90;
      return [am, pm].find((c) => c >= from) ?? pm;
    }
    return p.h >= 7 && p.h <= 11 ? am : pm;
  };
  const soonestAfter = (from: number, p: Parsed) =>
    options(p).filter((c) => c !== from).sort((x, y) => after(from, x) - after(from, y))[0];
  const soonestBefore = (to: number, p: Parsed) =>
    options(p).filter((c) => c !== to).sort((x, y) => after(x, to) - after(y, to))[0];

  let start: number | null = null;
  let end: number | null = null;
  if (s && e) {
    if (!s.fixed && (e.fixed || opts.hint)) {
      end = hinted(e);
      start = soonestBefore(end, s);
    } else {
      start = alone(s);
      end = e.fixed ? e.mins : soonestAfter(start, e);
    }
  } else if (s) start = alone(s);
  else if (e) end = alone(e);
  return { start: start == null ? null : hhmmOf(start), end: end == null ? null : hhmmOf(end), bad };
}
const fmtClock12 = (hhmm: string) => {
  const h = Number(hhmm.slice(0, 2));
  return `${h % 12 || 12}:${hhmm.slice(3)} ${h < 12 ? "AM" : "PM"}`;
};

/**
 * In a message that lists several events, one that only says when it ends ("eat until
 * 2:15" after "run 1:15 to 1:45") starts when the event before it on the same day ended.
 * Done in code because the model doesn't always copy that time across.
 */
export function chainEventStarts<T extends { name: string; input: Record<string, unknown> }>(calls: T[]): T[] {
  const text = (v: unknown) => (typeof v === "string" && v.trim() ? v : null);
  // Only the event just before counts: if it has no end, there's nothing to chain from (the start is asked).
  let prev: { end: string | null; day: string | null } | null = null;
  return calls.map((c) => {
    if (c.name !== "add_event") return c;
    const day = text(c.input.date_text);
    const start = text(c.input.start_text);
    const end = text(c.input.end_text);
    const out = !start && end && prev?.end && prev.day === day ? { ...c, input: { ...c.input, start_text: prev.end } } : c;
    prev = { end, day };
    return out;
  });
}

// The owner's own words for "this repeats every week". Checked in code so the model can't add a repeat on its own.
const REPEAT_WORDS = /\b(weekly|recurring|repeat(s|ing)?|every\s+week|each\s+week|every\s+(mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)(day)?s?|(mon|tues|wednes|thurs|fri|satur|sun)days)\b/i;

const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
/** "Every Saturday", "Every Saturday until Dec 12". */
const repeatsLabel = (date: string, until: string | null) =>
  `Every ${WEEKDAY_NAMES[new Date(`${date}T12:00:00`).getDay()]}${until ? ` until ${fmtDay(until)}` : ""}`;

const addEvent: ToolDef = {
  name: "add_event",
  display: "Calendar event",
  confirm: { title: "Add to Google Calendar?", action: "Add" },
  definition: {
    name: "add_event",
    description:
      "Something to put on the owner's Google Calendar at a date (and usually a time): 'dentist friday 3pm', " +
      "'dinner with Sam tomorrow 7-9pm at Tatte', 'flight to SF Nov 3', or one that repeats every week ('weekly recurring event saturday 5pm: mock interview'). " +
      "Not for reminders without a calendar slot ('remind me to…' is add_reminder).",
    // Not strict: strict tools share a 16-nullable-field budget. Code re-checks every argument.
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["title", "date_text", "start_text", "end_text", "am_pm", "weekly", "until_text", "location", "confidence"],
      properties: {
        title: { type: "string", description: "What the event is, copied exactly from the message, without the date, time, place or how often it repeats." },
        date_text: { type: ["string", "null"], description: "The day exactly as written ('friday', 'tomorrow', 'Nov 3', '11/3'). Null if none." },
        start_text: {
          type: ["string", "null"],
          description:
            "The start time exactly as written ('3pm', '7', '1:15', 'noon'), am/pm or not. When the message lists events in order and this one only says " +
            "when it ends ('eat until 2:15' after 'run 1:15 to 1:45'), copy the time the event before it ends ('1:45'). 'During that same period' or " +
            "'at the same time' copies that event's start. Null only if no time applies (an all-day event).",
        },
        end_text: {
          type: ["string", "null"],
          description: "The end time exactly as written ('9pm' in '7-9pm', '2:15' in 'until 2:15', '3:30' in 'get home around 3:30'). For 'that same period', copy that event's end. Null if not said.",
        },
        am_pm: {
          type: ["string", "null"],
          enum: ["am", "pm", null],
          description: "Only when the times have no am/pm written but the message makes it clear: 'dinner at 7' or 'tonight at 9' = pm, 'breakfast at 8' or 'this morning' = am. Null otherwise; code works out the rest.",
        },
        weekly: {
          type: "boolean",
          description: "True only when the owner says this event repeats every week ('weekly', 'recurring', 'every week', 'every Saturday'). False for a one-time event.",
        },
        until_text: { type: ["string", "null"], description: "For a weekly event, when it stops, exactly as written ('Dec 12' in 'until Dec 12'). Null if not said." },
        location: { type: ["string", "null"], description: "Where, copied exactly ('at Tatte' = 'Tatte'). Null if not said." },
        confidence,
      },
    },
  },
  async check(input, ctx) {
    const title = verbatim(input.title, ctx.text) ?? (typeof input.title === "string" ? input.title.trim() : "");
    if (!title) return { status: "invalid", detail: "The event needs a name." };
    const dateText = verbatim(input.date_text, ctx.text);
    // No day said = today. A day that was said but can't be read is asked, not assumed.
    const date = dateText ? dueFrom(dateText, ctx.today) : ctx.today;
    const startText = verbatim(input.start_text, ctx.text);
    const endText = verbatim(input.end_text, ctx.text);
    const hint = input.am_pm === "am" || input.am_pm === "pm" ? input.am_pm : null;
    const { start, end, bad } = resolveTimes(startText, endText, { hint, today: date === ctx.today, clock: ctx.clock });
    const location = verbatim(input.location, ctx.text);
    // All day only when no time at all was said; an end with no start asks for the start.
    const allDay = !startText && !endText;
    // Weekly only when the model says so and the owner's words do too, so a one-off never repeats by mistake.
    const weekly = input.weekly === true && REPEAT_WORDS.test(ctx.text);
    const untilText = weekly ? verbatim(input.until_text, ctx.text) : null;
    const until = untilText ? dueFrom(untilText, ctx.today) : null;
    if (untilText && !until) return { status: "invalid", detail: `Couldn't read when it stops ("${untilText}"). Say a date, like "until Dec 12".` };
    if (until && date && until < date) return { status: "invalid", detail: `It would stop (${fmtDay(until)}) before it starts (${fmtDay(date)}).` };
    const count = until && date ? Math.floor(daysBetween(date, until) / 7) + 1 : null;
    const resolved: Resolved = { title, date, start, end: bad.includes("end") ? null : end, allDay, location, weekly, until, count };
    const missing: MissingField[] = [];
    if (!date) missing.push({ name: "date", label: dateText ? `Date ("${dateText}")` : "Date", type: "date" });
    if (!allDay && !start) missing.push({ name: "start", label: startText ? `Start time ("${startText}")` : "Start time", type: "time" });
    if (missing.length) return { status: "missing", resolved, title: `Calendar: ${title}`, missing };

    const when = resolved.allDay ? "all day" : end ? `${fmtClock12(start!)}–${fmtClock12(end)}` : fmtClock12(start!);
    const fields: [string, string][] = [["Event", title], ["Date", fmtDay(date!)], ["Time", when]];
    if (weekly) fields.splice(1, 1, ["Repeats", repeatsLabel(date!, until)], ["Starts", fmtDay(date!)]);
    if (location) fields.push(["Where", location]);
    const on = weekly ? `${repeatsLabel(date!, until).replace(/^Every/, "every")}, starting ${fmtDay(date!)}` : fmtDay(date!);
    // Always asked first: it writes to Google, outside the app, and chat Undo can't reach it.
    return {
      status: "ready", resolved, fields,
      warnings: [`“${title}”, ${on}, ${when}${location ? `, at ${location}` : ""}`],
    };
  },
  fill(r, values) {
    const out = { ...r };
    if (!out.date) {
      const v = String(values.date ?? "").trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return "Pick a date.";
      out.date = v;
    }
    if (!out.allDay && !out.start) {
      const v = String(values.start ?? "").trim();
      if (!/^\d{2}:\d{2}$/.test(v)) return "Pick a start time.";
      out.start = v;
    }
    return out;
  },
  async commit(r, db) {
    const { createAdminClient } = await import("@/utils/supabase/admin");
    const { createEvent } = await import("@/lib/google/calendar");
    const { refreshWatch } = await import("@/lib/watch/refresh");
    const admin = createAdminClient();
    if (!admin) return { status: "failed", detail: "SUPABASE_SECRET_KEY is not set on the server." };
    // The Google switch was checked before commit (TOOL_FEATURE in run.ts).
    const userId = (await db.auth.getClaims()).data?.claims?.sub;
    if (!userId) return { status: "failed", detail: "Not signed in." };
    const { data: settings } = await db.from("settings").select("timezone").eq("id", 1).single();
    let created: { id: string };
    try {
      created = await createEvent({ admin, userId }, settings?.timezone ?? "America/New_York", {
        calendarId: "primary", title: String(r.title), allDay: Boolean(r.allDay), date: String(r.date),
        start: (r.start as string | null) ?? null, end: (r.end as string | null) ?? null, location: (r.location as string | null) ?? null,
        weekly: r.weekly ? { count: (r.count as number | null) ?? null } : null,
      });
    } catch (e) {
      return { status: "failed", detail: e instanceof Error ? e.message : "Google Calendar didn't take it." };
    }
    // Show it on Watch right away.
    const { data: cals } = await admin.from("watch_sources").select("id").eq("kind", "calendar").eq("user_id", userId);
    if (cals?.length) await refreshWatch(admin, { ids: cals.map((c) => c.id), force: true, userId }).catch(() => {});
    const when = r.allDay ? "all day" : fmtClock12(String(r.start));
    // Not in the actions log (it lives in Google): the card's Undo deletes it there instead.
    const day = r.weekly ? repeatsLabel(String(r.date), (r.until as string | null) ?? null) : fmtDay(String(r.date));
    return { status: "saved", label: `Calendar: ${r.title}, ${day}, ${when}`, actionId: null, googleEvent: { calendarId: "primary", eventId: created.id } };
  },
};

// ---- Portfolio (public site, through its editor API) -----------------------------------
//
// Every portfolio change is asked first (the site is public; chat Undo can't reach it).
// Text is the owner's: each phrase must appear in the message, or it's left out and the
// card says so. Editing whole items stays in the Portfolio tab's forms.

const PORTFOLIO_LIVE = "It's live on the site 1–2 minutes after saving.";

/** The owner's phrases from a model-proposed list: kept only when they appear in the message. */
function ownWords(xs: unknown, text: string): { kept: string[]; dropped: string[] } {
  const kept: string[] = [], dropped: string[] = [];
  for (const x of Array.isArray(xs) ? xs : []) {
    if (typeof x !== "string" || !x.trim()) continue;
    const v = verbatim(x.trim(), text);
    if (v) kept.push(v);
    else dropped.push(x.trim());
  }
  return { kept, dropped };
}
const droppedNote = (d: string[]) => (d.length ? ` Left out (not in your words): ${d.map((x) => `“${x}”`).join(", ")}.` : "");

const MONTH_NAMES_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "february 2026", "Feb '26", "feb" (this year) -> "Feb 2026". Null if no month is named. */
export function monthLabelFrom(text: string | null, today: string): string | null {
  const t = (text ?? "").toLowerCase();
  const m = t.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\b/);
  if (!m) return null;
  const y = t.match(/\b(20\d{2})\b/) ?? t.match(/['’](\d{2})\b/);
  const year = y ? (y[1].length === 2 ? `20${y[1]}` : y[1]) : today.slice(0, 4);
  return `${MONTH_NAMES_SHORT[MONTH_NAMES.indexOf(m[1])]} ${year}`;
}

const portfolioAddProject: ToolDef = {
  name: "portfolio_add_project",
  display: "Portfolio project",
  definition: {
    name: "portfolio_add_project",
    description:
      "Add a project to the owner's public portfolio website, e.g. 'add Talos to my portfolio: personal tracking PWA, Next.js, Supabase, Full-Stack'. " +
      "Copy every phrase exactly from the message; never write or improve text.",
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["title", "bullets", "skills", "tags", "date_range", "repo_url", "confidence"],
      properties: {
        title: { type: "string", description: "Project name, copied exactly." },
        bullets: { type: "array", items: { type: "string" }, description: "Descriptions copied exactly from the message; the first is the one-line summary. Empty if none." },
        skills: { type: "array", items: { type: "string" }, description: "Technologies the owner named, copied exactly." },
        tags: { type: "array", items: { type: "string", enum: ["Full-Stack", "ML", "Data Science", "CV", "NLP"] }, description: "Only if the owner named one of these." },
        date_range: { type: ["string", "null"], description: "Dates exactly as written ('Oct 2026 – Nov 2026'). Null if none." },
        repo_url: { type: ["string", "null"], description: "A repo link exactly as written. Null if none." },
        confidence,
      },
    },
  },
  async check(input, ctx) {
    const title = verbatim(input.title, ctx.text);
    if (!title?.trim()) return { status: "invalid", detail: "Name the project exactly as it should appear." };
    const bullets = ownWords(input.bullets, ctx.text);
    const skills = ownWords(input.skills, ctx.text);
    const tags = (Array.isArray(input.tags) ? input.tags : []).filter((t): t is string =>
      typeof t === "string" && ["Full-Stack", "ML", "Data Science", "CV", "NLP"].includes(t) && new RegExp(`\\b${t.replace("-", "[- ]?")}\\b`, "i").test(ctx.text));
    const dateRange = verbatim(input.date_range, ctx.text);
    const url = verbatim(input.repo_url, ctx.text);
    const repoUrl = url && /^https?:\/\//.test(url) ? url : null;
    const resolved: Resolved = { title: title.trim(), bullets: bullets.kept, skills: skills.kept, tags, dateRange, repoUrl };
    const fields: [string, string][] = [["Project", title.trim()]];
    if (bullets.kept.length) fields.push(["Summary", bullets.kept[0]]);
    if (skills.kept.length) fields.push(["Skills", skills.kept.join(", ")]);
    if (tags.length) fields.push(["Tags", tags.join(", ")]);
    return {
      status: "ready", resolved, fields,
      warnings: [`Add “${title.trim()}” to the top of your public portfolio's Projects${skills.kept.length ? ` (${skills.kept.join(", ")})` : ""}?${droppedNote([...bullets.dropped, ...skills.dropped])} ${PORTFOLIO_LIVE}`],
    };
  },
  async commit(r) {
    const { addItem } = await import("@/lib/portfolio/ops");
    try {
      await addItem("projects", {
        title: String(r.title), bullets: r.bullets as string[], skills: r.skills as string[], tags: r.tags as string[],
        dateRange: (r.dateRange as string | null) ?? undefined, repoUrl: (r.repoUrl as string | null) ?? undefined,
      });
    } catch (e) {
      return { status: "failed", detail: e instanceof Error ? e.message : "The portfolio didn't take it." };
    }
    return { status: "saved", label: `Portfolio: added project ${r.title} (live in 1–2 min)`, actionId: null };
  },
};

const portfolioSetMonth: ToolDef = {
  name: "portfolio_set_timeline_month",
  display: "Portfolio timeline",
  definition: {
    name: "portfolio_set_timeline_month",
    description:
      "Set one month on the owner's public portfolio timeline, e.g. 'portfolio timeline Oct 2026: SWE Intern at Flexcar'. " +
      "One call per month (a Jun–Aug internship is three calls). Copy every entry exactly.",
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["month_text", "employer", "courses", "certs", "projects", "confidence"],
      properties: {
        month_text: { type: "string", description: "The month exactly as written ('Oct 2026', 'february')." },
        employer: { type: "array", items: { type: "string" }, description: "Jobs or roles that month, copied exactly." },
        courses: { type: "array", items: { type: "string" }, description: "Classes that month, copied exactly." },
        certs: { type: "array", items: { type: "string" }, description: "Certifications that month, copied exactly." },
        projects: { type: "array", items: { type: "string" }, description: "Project names that month, copied exactly." },
        confidence,
      },
    },
  },
  async check(input, ctx) {
    const monthLabel = monthLabelFrom(verbatim(input.month_text, ctx.text), ctx.today);
    if (!monthLabel) return { status: "invalid", detail: "Name the month (like Oct 2026)." };
    const lists = Object.fromEntries((["employer", "courses", "certs", "projects"] as const).map((k) => [k, ownWords(input[k], ctx.text)]));
    const kept = Object.fromEntries(Object.entries(lists).map(([k, v]) => [k, v.kept]));
    const dropped = Object.values(lists).flatMap((v) => v.dropped);
    if (!Object.values(kept).some((v) => v.length)) return { status: "invalid", detail: `Nothing to put on ${monthLabel}.${droppedNote(dropped)}` };
    // Setting a month replaces what's there: say so when it already has entries.
    let replaces = "";
    try {
      const { getContent } = await import("@/lib/portfolio/client");
      const { items } = await getContent<{ monthLabel: string }>("timeline");
      if (items.some((m) => m.monthLabel === monthLabel)) replaces = ` This replaces what's on ${monthLabel} now.`;
    } catch {
      // Unreachable now; the save will report it.
    }
    const entries = Object.values(kept).flat();
    return {
      status: "ready", resolved: { monthLabel, ...kept }, fields: [["Month", monthLabel], ["Entries", entries.join(", ")]],
      warnings: [`Set ${monthLabel} on your public portfolio timeline to: ${entries.join(", ")}?${replaces}${droppedNote(dropped)} ${PORTFOLIO_LIVE}`],
    };
  },
  async commit(r) {
    const { setMonth } = await import("@/lib/portfolio/ops");
    try {
      await setMonth({
        monthLabel: String(r.monthLabel), employer: r.employer as string[], courses: r.courses as string[],
        certs: r.certs as string[], projects: r.projects as string[],
      });
    } catch (e) {
      return { status: "failed", detail: e instanceof Error ? e.message : "The portfolio didn't take it." };
    }
    return { status: "saved", label: `Portfolio: timeline ${r.monthLabel} set (live in 1–2 min)`, actionId: null };
  },
};

const portfolioAddCard: ToolDef = {
  name: "portfolio_add_card",
  display: "Portfolio card",
  definition: {
    name: "portfolio_add_card",
    description:
      "Add an experience or certification card to the owner's public portfolio, e.g. 'add a portfolio card: SWE Intern @ Flexcar, built the fleet dashboard, React, Go'. " +
      "Copy every phrase exactly. Logos are added in the Portfolio tab.",
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["section", "title", "bullets", "skills", "confidence"],
      properties: {
        section: { type: "string", enum: ["experience", "certification"] },
        title: { type: "string", description: "Card title copied exactly, usually 'Role @ Company'." },
        bullets: { type: "array", items: { type: "string" }, description: "What the owner said they did, copied exactly." },
        skills: { type: "array", items: { type: "string" }, description: "Technologies named, copied exactly." },
        confidence,
      },
    },
  },
  async check(input, ctx) {
    const title = verbatim(input.title, ctx.text);
    if (!title?.trim()) return { status: "invalid", detail: "Give the card title exactly as it should appear." };
    const section = input.section === "certification" ? "certification" : "experience";
    const bullets = ownWords(input.bullets, ctx.text);
    const skills = ownWords(input.skills, ctx.text);
    return {
      status: "ready", resolved: { section, title: title.trim(), bullets: bullets.kept, skills: skills.kept },
      fields: [["Card", title.trim()], ["Section", section], ...(bullets.kept.length ? [["Bullets", bullets.kept.join(" · ")] as [string, string]] : [])],
      warnings: [`Add “${title.trim()}” to the top of your public portfolio's ${section === "experience" ? "Experiences" : "Certifications"} (no logo)?${droppedNote([...bullets.dropped, ...skills.dropped])} ${PORTFOLIO_LIVE}`],
    };
  },
  async commit(r) {
    const { addItem } = await import("@/lib/portfolio/ops");
    try {
      await addItem("cards", { section: r.section as "experience" | "certification", title: String(r.title), logo: "", bullets: r.bullets as string[], skills: r.skills as string[] });
    } catch (e) {
      return { status: "failed", detail: e instanceof Error ? e.message : "The portfolio didn't take it." };
    }
    return { status: "saved", label: `Portfolio: added card ${r.title} (live in 1–2 min)`, actionId: null };
  },
};

const portfolioSetHidden: ToolDef = {
  name: "portfolio_set_hidden",
  display: "Portfolio hide/show",
  definition: {
    name: "portfolio_set_hidden",
    description: "Hide an item from the owner's public portfolio (kept in the data) or show it again, e.g. 'hide the blackjack project from my portfolio'.",
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["file", "match", "hidden", "confidence"],
      properties: {
        file: { type: "string", enum: ["projects", "timeline", "cards"] },
        match: { type: "string", description: "The item's title (or month like 'Feb 2026') as the owner wrote it." },
        hidden: { type: "boolean", description: "true to hide, false to show again." },
        confidence,
      },
    },
  },
  async check(input) {
    const file = ["projects", "timeline", "cards"].includes(String(input.file)) ? (String(input.file) as "projects" | "timeline" | "cards") : null;
    if (!file || typeof input.match !== "string") return { status: "invalid", detail: "Say which portfolio item." };
    const { getContent } = await import("@/lib/portfolio/client");
    const { findOne, keyOf } = await import("@/lib/portfolio/types");
    let name: string;
    try {
      const { items } = await getContent<Record<string, unknown>>(file);
      name = String(items[findOne(items, keyOf(file), input.match)][keyOf(file)]);
    } catch (e) {
      return { status: "invalid", detail: e instanceof Error ? e.message : "Couldn't read the portfolio." };
    }
    const hidden = input.hidden !== false;
    return {
      status: "ready", resolved: { file, match: name, hidden }, fields: [["Item", name], ["Change", hidden ? "Hide" : "Show"]],
      warnings: [`${hidden ? "Hide" : "Show"} “${name}” on your public portfolio?${hidden ? " It stays in the data; you can show it again." : ""} ${PORTFOLIO_LIVE}`],
    };
  },
  async commit(r) {
    const { setHidden } = await import("@/lib/portfolio/ops");
    try {
      await setHidden(r.file as "projects" | "timeline" | "cards", String(r.match), Boolean(r.hidden));
    } catch (e) {
      return { status: "failed", detail: e instanceof Error ? e.message : "The portfolio didn't take it." };
    }
    return { status: "saved", label: `Portfolio: ${r.hidden ? "hid" : "showed"} ${r.match} (live in 1–2 min)`, actionId: null };
  },
};

// ---- Recommendations & Experiences ------------------------------------------------------

type PendingExp = { id: string; title: string; category: string; recommended_by: string | null };

async function pendingExperiences(db: Db): Promise<PendingExp[]> {
  const { data } = await db.from("life_experiences").select("id, title, category, recommended_by").eq("status", "pending").is("deleted_at", null);
  return data ?? [];
}

/** The owner's live Recommendations category it names (any case), or null. */
const expCategory = (v: unknown, ctx: Pick<Ctx, "experienceCategories">) => liveMatch(ctx.experienceCategories ?? DEFAULT_EXPERIENCE_ROWS, v);
const categoryOptions = (ctx: Pick<Ctx, "experienceCategories">) => liveNames(ctx.experienceCategories ?? DEFAULT_EXPERIENCE_ROWS);

/** Card fields for checking a pending item off. */
const completeOption = (e: PendingExp) => ({
  resolved: { mode: "complete", id: e.id, title: e.title } as Resolved,
  fields: [["Done", e.title], ["Category", e.category], ...(e.recommended_by ? [["Recommended by", e.recommended_by] as [string, string]] : [])] as [string, string][],
});

/** The pending items a phrase means: one clear match, a few close ones, or none. */
function pickPending(said: string, pending: PendingExp[]) {
  const hits = closest(said, pending, (e) => [e.title]);
  if (!hits.length) return { kind: "none" as const };
  if (hits.length > 1 && hits[1].score > hits[0].score - 0.15) return { kind: "ambiguous" as const, items: hits.map((h) => h.item) };
  return { kind: "one" as const, item: hits[0].item };
}

const addExperience: ToolDef = {
  name: "add_experience",
  display: "Recommendation",
  definition: {
    name: "add_experience",
    description:
      "Something recommended to the owner to read, watch, listen to, eat at, try or do: 'add Atomic Habits to books recommended by Sarah', " +
      "'Dave says I should try bouldering', 'Mom recommended the Roth IRA', 'add Kendrick's new album'. Also something they already did that " +
      "isn't on their list ('I did a bouldering class, Dave recommended it'): set completed. Finishing something already on the list is complete_experience. " +
      "Not a reminder, journal entry or spending.",
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["title", "category", "recommended_by", "completed", "confidence"],
      properties: {
        title: { type: "string", description: "The thing itself, copied as the owner wrote it ('Atomic Habits', 'Japan trip')." },
        // The enum is the owner's live list, filled in per message (withOwnerLists).
        category: { type: ["string", "null"], enum: [...liveNames(DEFAULT_EXPERIENCE_ROWS), null], description: "The closest of the owner's categories. Null if none fits." },
        recommended_by: { type: ["string", "null"], description: "Who or what recommended it, copied as written ('Sarah', 'Twitter'). Null if not said." },
        completed: { type: "boolean", description: "True only if the owner says they already did it." },
        confidence,
      },
    },
  },
  async check(input, ctx) {
    const title = verbatim(input.title, ctx.text)?.trim();
    if (!title) return { status: "invalid", detail: "Couldn't tell what the recommendation is." };
    const recommendedBy = verbatim(input.recommended_by, ctx.text)?.trim() || null;
    const completed = input.completed === true;
    const category = expCategory(input.category, ctx);
    // Already on the list and now done: check that one off rather than add a second.
    if (completed) {
      const hit = pickPending(title, await pendingExperiences(ctx.db));
      if (hit.kind === "one") {
        const o = completeOption(hit.item);
        return { status: "ready", ...o, warnings: [] };
      }
    }
    // The categories on offer, so fill can check the card's pick (it has no ctx).
    const resolved: Resolved = { mode: "add", title, category, recommended_by: recommendedBy, completed, category_options: categoryOptions(ctx) };
    if (!category) {
      return { status: "missing", resolved, title: completed ? `Experience: ${title}` : `Recommendation: ${title}`,
        missing: [{ name: "category", label: "Category", type: "select", options: categoryOptions(ctx) }] };
    }
    const fields: [string, string][] = [[completed ? "Done" : "To try", title], ["Category", category]];
    if (recommendedBy) fields.push(["Recommended by", recommendedBy]);
    return { status: "ready", resolved, fields, warnings: [] };
  },
  fill(r, values) {
    const options = Array.isArray(r.category_options) ? (r.category_options as string[]) : liveNames(DEFAULT_EXPERIENCE_ROWS);
    const want = String(values.category ?? "").trim().toLowerCase();
    const category = options.find((c) => c.toLowerCase() === want);
    return category ? { ...r, category } : "Pick a category.";
  },
  commit: commitExperience,
};

const completeExperience: ToolDef = {
  name: "complete_experience",
  display: "Experience",
  definition: {
    name: "complete_experience",
    description:
      "The owner finished or did something from their recommendations list: 'I finished Atomic Habits', 'checked off the Japan trip', " +
      "'watched Severance', 'went to Joe's Pizza finally'. Code matches it to the list.",
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["title", "confidence"],
      properties: {
        title: { type: "string", description: "What they finished, copied as the owner wrote it ('Atomic Habits', 'the Japan trip')." },
        confidence,
      },
    },
  },
  async check(input, ctx) {
    const title = verbatim(input.title, ctx.text)?.trim();
    if (!title) return { status: "invalid", detail: "Couldn't tell what was finished." };
    const hit = pickPending(title, await pendingExperiences(ctx.db));
    if (hit.kind === "one") {
      const o = completeOption(hit.item);
      return { status: "ready", ...o, warnings: [] };
    }
    if (hit.kind === "ambiguous") return { status: "ambiguous", title: "Which one?", options: hit.items.map(completeOption) };
    // Not on the list: offer to log it straight to Experiences.
    return {
      status: "missing",
      resolved: { mode: "add", title, category: null, recommended_by: null, completed: true, category_options: categoryOptions(ctx) },
      title: `"${title}" isn't on your list. Log it as an experience?`,
      missing: [{ name: "category", label: "Category", type: "select", options: categoryOptions(ctx) }],
    };
  },
  fill: (r, values) => addExperience.fill!(r, values),
  commit: commitExperience,
};

async function commitExperience(r: Resolved, db: Db): Promise<Commit> {
  if (r.mode === "complete") {
    const out = await rpc(db, "complete_experience", { p_id: r.id, p_tool: "complete_experience" });
    if (out?.status === "not_found") return { status: "failed", detail: `"${r.title}" was already checked off.` };
    if (out?.status !== "saved" || !out.row) return { status: "failed" };
    return { status: "saved", label: `Done: ${String(out.row.title)} (${String(out.row.category)}). Add a note or rating in Recommendations.`, actionId: out.action_id ?? null };
  }
  if (typeof r.category !== "string" || !r.category) return { status: "failed", detail: "Pick a category." };
  const out = await rpc(db, "add_experience", {
    p_title: r.title, p_category: r.category, p_recommended_by: r.recommended_by, p_completed: r.completed === true, p_tool: "add_experience",
  });
  if (out?.status === "conflict") return { status: "failed", detail: `"${String(out.existing?.title ?? r.title)}" is already on your list.` };
  if (out?.status !== "saved" || !out.row) return { status: "failed" };
  const row = out.row;
  const by = row.recommended_by ? `, from ${String(row.recommended_by)}` : "";
  return { status: "saved", label: `${row.status === "completed" ? "Experience" : "To try"}: ${String(row.title)} (${String(row.category)}${by})`, actionId: out.action_id ?? null };
}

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
