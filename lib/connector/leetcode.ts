// The Claude connector's LeetCode tools (spec: tmp/builders/connector-spec-v2.md, slice 3):
// log_leetcode, and the redo queue (list_redo_queue, add_to_redo_queue, clear_redo_item).
//
// log_leetcode writes through log_leetcode, the database function chat's log_leetcode
// uses (saveLeetcode in lib/agent/tools/leetcode), after the same catalog matching chat does
// (lc_lookup, then lib/agent/lcMatch.ts). The redo queue is the redo_queue view: a problem
// is queued while its latest attempt has redo set. Adding and clearing flip that flag on the
// latest attempt with set_leetcode_redo, as the LeetCode tab's Clear button does
// (lib/leetcodeData.ts). Every write logs an actions row on leetcode_log, so undo_last works.

import { fmtDay } from "@/lib/date";
import { parseMinutes } from "@/lib/agent/tools/leetcode/parseMinutes";
import { saveLeetcode } from "@/lib/agent/tools/leetcode/saveLeetcode";
import { rpc } from "@/lib/agent/tools/rpc";
import { matchTitle } from "@/lib/agent/lcMatch";
import { leetcodeWarnings } from "@/lib/validate";
import { ask, CONFIRM_TOKEN_PROP, confirmGate, dateConflict, dayArg, dayLabel, idArg, isOutcome, likePattern, noChange, NO_SOURCE, ownerDay, ownWords, refused, sameName, sourceText, str } from "./args";
import type { ConnectorDb, ConnectorTool, ToolOutcome } from "./types";

export const LOG_LEETCODE_TOOL = "mcp:log_leetcode";
export const REDO_ADD_TOOL = "mcp:add_to_redo_queue";
export const REDO_CLEAR_TOOL = "mcp:clear_redo_item";

const HINTS = ["none", "small", "multiple"] as const;
const RESULTS = ["solved", "optimal", "suboptimal", "failed"] as const;
const LEVELS = ["easy", "medium", "hard"] as const;
const AS_TYPED = " (as typed)";

type Row = Record<string, unknown>;
type Catalog = { id: string; title: string; difficulty: string | null };

/** An enum argument: null when left out, the value when allowed, an outcome when it's something else. */
function oneOf<T extends string>(v: unknown, allowed: readonly T[], name: string): T | null | ToolOutcome {
  if (v === undefined || v === null || v === "") return null;
  const hit = allowed.find((a) => a === v);
  return hit ?? refused(`${name} must be one of ${allowed.join(", ")}.`, "invalid_input");
}

/** Exact catalog title or alias, ignoring case (lc_lookup, as chat looks it up). Several rows: the name is ambiguous. */
async function lookup(db: ConnectorDb, title: string): Promise<Catalog[]> {
  const { data, error } = await db.rpc("lc_lookup", { p_title: title });
  if (error) throw new Error("lc_lookup failed");
  return (data ?? []) as Catalog[];
}

// ---- log_leetcode --------------------------------------------------------------------------

const logLeetcode: ConnectorTool = {
  name: "log_leetcode",
  title: "Log LeetCode problem",
  description:
    "Log a LeetCode problem the owner attempted ('Koko eating bananas 25 minutes, solved, no hints'). title is the problem as they named it; it's matched to the TALOS catalog " +
    "(which sets difficulty and topic). result only from their words: solved/done = solved, optimal only if they say optimal, not optimal = suboptimal, gave up/looked at the answer = failed. " +
    "hints: none, small (one or two small hints) or multiple. time_text is the time exactly as written ('25 minutes', '28:14'). notes: any other remark, copied exactly. " +
    "redo true only if they say to redo it or put it in the redo queue; the tool then asks the owner to confirm that before logging. difficulty and topic only matter for a problem not in the catalog. date only when they named a day (YYYY-MM-DD); leave out for today. " +
    "Returns saved (with a receipt), needs_input (when it lists problem titles, ask which one they meant and call again with title set to it; for the option ending '(as typed)', " +
    "call again with as_typed true; when it asks to confirm, call again with confirmed true and the question's confirm_token only if they say yes), or refused (say why).",
  annotations: { readOnlyHint: false, destructiveHint: false },
  inputSchema: {
    type: "object",
    additionalProperties: false,
    required: ["title", "source_text"],
    properties: {
      title: { type: "string", description: "The problem name as the owner wrote it, or a title this tool offered." },
      as_typed: { type: "boolean", description: "True when the owner picked the '(as typed)' option: keep their name instead of a catalog title." },
      time_text: { type: "string", description: "The time exactly as written, e.g. '25 minutes', '28:14'. Leave out if none." },
      hints: { type: "string", enum: [...HINTS] },
      result: { type: "string", enum: [...RESULTS] },
      redo: { type: "boolean", description: "True only if the owner says to redo it or put it in the redo queue." },
      notes: { type: "string", description: "Any other remark, copied exactly from the owner's words. Leave out if none." },
      difficulty: { type: "string", enum: [...LEVELS], description: "Only used if the problem isn't in the catalog." },
      topic: { type: "string", description: "Only used if the problem isn't in the catalog." },
      date: { type: "string", description: "YYYY-MM-DD, only when the owner named a day. Leave out for today." },
      confirmed: { type: "boolean", description: "True only after the owner said yes to a question this tool asked." },
      confirm_token: CONFIRM_TOKEN_PROP,
      source_text: { type: "string", description: "Every message the owner sent about this problem, exactly as written, in order, one per line." },
    },
  },

  async run(db, input, { now }) {
    const text = sourceText(input);
    if (!text) return NO_SOURCE;
    const title = str(input.title);
    if (!title) return ask("Which problem was it?");
    const hints = oneOf(input.hints, HINTS, "hints");
    const result = oneOf(input.result, RESULTS, "result");
    const difficulty = oneOf(input.difficulty, LEVELS, "difficulty");
    if (isOutcome(hints)) return hints;
    if (isOutcome(result)) return result;
    if (isOutcome(difficulty)) return difficulty;

    // The time is a number the owner typed: their exact words, read the way chat reads them.
    let minutes: number | null = null;
    const timeIn = str(input.time_text);
    if (timeIn) {
      const said = ownWords(timeIn, text);
      if (!said) return refused(`"${timeIn}" isn't in the owner's words, so it can't be logged as the time.`, "not_in_source_text");
      minutes = parseMinutes(said);
      if (minutes == null) return refused(`"${said}" can't be read as a time. Pass it as written, e.g. '25 minutes' or '28:14'.`, "invalid_input");
    }
    let notes: string | null = null;
    if (str(input.notes)) {
      notes = ownWords(str(input.notes)!, text);
      if (!notes) return refused("notes must be the owner's own words, copied exactly.", "not_in_source_text");
    }

    // Which problem: an exact catalog title or alias, else a clear word match, else the owner picks.
    let name = title;
    // The catalog entry the write links to, which is the redo queue's key for the problem (else its title).
    let catalogId: string | null = null;
    const hits = await lookup(db, title);
    if (hits.length > 1) return ask(`"${title}" matches ${hits.length} problems: ${hits.map((h) => h.title).join("; ")}. Which one?`, hits.map((h) => h.title));
    if (!hits.length) {
      if (input.as_typed !== true) {
        const { data: catalog, error } = await db.from("lc_catalog").select("id, title, aliases, difficulty");
        if (error) throw new Error("couldn't read the LeetCode catalog");
        const m = matchTitle(title, (catalog ?? []) as { id: string; title: string; aliases: string[]; difficulty: string | null }[]);
        if (m.kind === "match") {
          name = m.entry.title;
          catalogId = m.entry.id;
        }
        if (m.kind === "options") {
          const options = [...m.entries.slice(0, 2).map((e) => e.title), `${title}${AS_TYPED}`];
          return ask(`"${title}" isn't an exact catalog title. Did the owner mean ${options.join(", or ")}?`, options);
        }
      }
      // Kept as the owner named it: then it must be their words.
      if (name === title && !ownWords(title, text)) {
        return refused(`"${title}" isn't in the owner's words or the catalog, so it can't be logged.`, "not_in_source_text");
      }
    } else {
      name = hits[0].title;
      catalogId = hits[0].id;
    }

    const { today } = await ownerDay(db, now);
    const date = dayArg(input.date, today, 60, 0);
    if (isOutcome(date)) return date;
    const conflict = dateConflict(date, text);
    if (conflict) return conflict;

    // One rule for confirming (confirmGate): everything to approve goes into one question, and its token answers all of it.
    const questions = [...leetcodeWarnings(minutes)];
    // Marking redo always needs the owner's yes, whatever their words say ("don't put it in redo"
    // mentions redo too). The queue holds each problem's latest attempt, so the question says
    // what the queue will actually show: a backdated attempt behind a later one isn't on it.
    let later: string[] = [];
    if (input.redo === true) {
      // The redo_queue view groups attempts by coalesce(catalog_id, lower(title)): the same key here.
      const read = db.from("leetcode_log").select("id, title, catalog_id, logical_date").is("deleted_at", null);
      const { data, error } = await (catalogId ? read.eq("catalog_id", catalogId) : read.ilike("title", likePattern(name)));
      if (error) throw new Error("couldn't read LeetCode attempts");
      const sameKey = (r: Row) => (catalogId ? r.catalog_id === catalogId : r.catalog_id == null && sameName(r.title, name));
      later = ((data ?? []) as Row[]).filter((r) => sameKey(r) && String(r.logical_date) > date).map((r) => String(r.id)).sort();
      questions.push(later.length
        ? `This marks the ${dayLabel(date)} attempt of ${name} redo, but it won't be on the redo queue: a later attempt is ${name}'s latest.`
        : `This puts ${name} on the redo queue.`);
    }
    // One write, hashed for the token and sent to the database as it is.
    const write = { date, title: name, minutes, hints, result, redo: input.redo === true, notes, difficulty, topic: str(input.topic) };
    const plain = `Log ${name}, ${dayLabel(date)}?`;
    const gate = confirmGate(input, "log_leetcode", questions.length ? `${questions.join(" ")} Log ${name} like that, ${dayLabel(date)}?` : null,
      { ...write, later }, plain);
    if (gate) return gate;

    const out = await saveLeetcode(db, write, LOG_LEETCODE_TOOL);
    if (out?.status === "ambiguous") return ask(`"${name}" matches more than one problem. Which one?`);
    if (out?.status !== "saved" || !out.row) throw new Error("log_leetcode failed");
    const row = out.row;
    const day = String(row.logical_date);
    const bits = [row.difficulty, row.minutes != null ? `${Number(row.minutes)} min` : null, row.result, row.hints ? `hints: ${row.hints}` : null].filter(Boolean);
    // The queue is the latest attempt per problem, so a backdated attempt marked redo may not be on it:
    // say what the queue actually holds, never what was asked for.
    // The write has happened: a failed check here never turns it into an error (a retry would log it twice).
    let queued: boolean | null = false;
    let queueNote = "";
    if (row.redo === true) {
      const q = await db.from("redo_queue").select("id").eq("id", String(row.id)).then((r) => r, () => ({ data: null, error: true }));
      queued = q.error ? null : !!q.data?.length;
      queueNote = queued === null
        ? " Marked redo; TALOS couldn't check the redo queue just now (list_redo_queue shows it)."
        : queued
          ? " On the redo queue."
          : " Marked redo, but it isn't on the redo queue: a later attempt is this problem's latest. add_to_redo_queue marks that one.";
    }
    return {
      status: "saved",
      receipt: {
        summary: `Logged LeetCode: ${row.title}${bits.length ? ` (${bits.join(", ")})` : ""}, ${dayLabel(day)}.${queueNote}`,
        on_redo_queue: queued,
        table: "leetcode_log",
        row_id: String(row.id),
        logical_date: day,
        action_id: out.action_id ?? null,
        title: String(row.title),
        in_catalog: row.catalog_id != null,
        minutes: row.minutes == null ? null : Number(row.minutes),
        hints: (row.hints as string | null) ?? null,
        result: (row.result as string | null) ?? null,
        redo: row.redo === true,
      },
    };
  },
};

// ---- The redo queue ------------------------------------------------------------------------

const QUEUE_COLS = "id, title, catalog_id, difficulty, logical_date, result, created_at";

const listRedoQueue: ConnectorTool = {
  name: "list_redo_queue",
  title: "LeetCode redo queue",
  description:
    "The owner's LeetCode redo queue, oldest first: each problem whose latest attempt is marked redo, with that attempt's date and result. An empty queue says \"no entries\".",
  annotations: { readOnlyHint: true, destructiveHint: false },
  inputSchema: { type: "object", additionalProperties: false, properties: {} },

  async run(db) {
    const { data, error } = await db.from("redo_queue").select(QUEUE_COLS);
    if (error) throw new Error("couldn't read the redo queue");
    const rows = (data ?? []) as Row[];
    if (!rows.length) return { status: "ok", data: { items: "no entries", summary: "The redo queue has no entries." } };
    const items = rows.map((r) => ({
      redo_id: String(r.id), title: String(r.title), difficulty: r.difficulty ?? null, last_attempt: r.logical_date, result: r.result ?? null,
    }));
    return {
      status: "ok",
      data: { items, summary: `${items.length} in the redo queue: ${items.map((i) => `${i.title} (${fmtDay(String(i.last_attempt))})`).join("; ")}.` },
    };
  },
};

/** A problem's attempts, newest first: by catalog problem when it's in the catalog, else by name (the redo_queue view's grouping). */
async function attemptsOf(db: ConnectorDb, title: string): Promise<{ name: string; rows: Row[] } | ToolOutcome> {
  const hits = await lookup(db, title);
  if (hits.length > 1) return ask(`"${title}" matches ${hits.length} problems: ${hits.map((h) => h.title).join("; ")}. Which one?`, hits.map((h) => h.title));
  const q = db.from("leetcode_log").select(`${QUEUE_COLS}, redo`).is("deleted_at", null);
  const { data, error } = hits.length ? await q.eq("catalog_id", hits[0].id) : await q.is("catalog_id", null).ilike("title", likePattern(title));
  if (error) throw new Error("couldn't read leetcode_log");
  const rows = ((data ?? []) as Row[]).filter((r) => hits.length || sameName(r.title, title)).sort((a, b) =>
    String(b.logical_date).localeCompare(String(a.logical_date)) || String(b.created_at).localeCompare(String(a.created_at)));
  return { name: hits[0]?.title ?? title, rows };
}

async function setRedo(db: ConnectorDb, row: Row, redo: boolean, tool: string, summary: string): Promise<ToolOutcome> {
  const out = await rpc(db, "set_leetcode_redo", { p_id: row.id, p_redo: redo, p_tool: tool });
  if (out?.status === "not_found") return refused(`That ${row.title} attempt was removed meanwhile. Nothing was changed.`, "not_found");
  if (out?.status !== "saved" || !out.row) throw new Error("set_leetcode_redo failed");
  return {
    status: "saved",
    receipt: { summary, table: "leetcode_log", row_id: String(row.id), logical_date: String(row.logical_date), action_id: out.action_id ?? null, title: String(row.title), redo },
  };
}

const addToRedoQueue: ConnectorTool = {
  name: "add_to_redo_queue",
  title: "Add to LeetCode redo queue",
  description:
    "Put a problem the owner already logged back on the redo queue ('add two sum to my redo queue'): marks its latest attempt redo. " +
    "For a new attempt, use log_leetcode with redo true instead. title as the owner named it. Returns saved (with a receipt), needs_input (when it lists titles, " +
    "ask which one and call again with title set to it), or refused (say why).",
  annotations: { readOnlyHint: false, destructiveHint: false },
  inputSchema: {
    type: "object",
    additionalProperties: false,
    required: ["title", "source_text"],
    properties: {
      title: { type: "string", description: "The problem, as the owner named it, or a title this tool offered." },
      source_text: { type: "string", description: "The owner's message, copied exactly." },
    },
  },

  async run(db, input) {
    const text = sourceText(input);
    if (!text) return NO_SOURCE;
    const title = str(input.title);
    if (!title) return ask("Which problem should go on the redo queue?");
    const found = await attemptsOf(db, title);
    if (isOutcome(found)) return found;
    const latest = found.rows[0];
    if (!latest) return refused(`No attempt at ${found.name} is logged, so there's nothing to queue. Log it with log_leetcode (redo true).`, "not_found");
    const day = fmtDay(String(latest.logical_date));
    if (latest.redo === true) {
      return noChange(`${latest.title} is already on the redo queue.`);
    }
    return setRedo(db, latest, true, REDO_ADD_TOOL, `Added ${latest.title} to the redo queue (its ${day} attempt).`);
  },
};

const clearRedoItem: ConnectorTool = {
  name: "clear_redo_item",
  title: "Clear LeetCode redo item",
  description:
    "Take a problem off the redo queue ('clear two sum from redo'), as the LeetCode tab's Clear button does. title as the owner named it, or redo_id from list_redo_queue " +
    "or from an option this tool returned. Logging a new attempt without redo also takes it off. Returns saved (with a receipt), needs_input (when it lists options, " +
    "show the titles and call again with redo_id set to the id in the one they pick), or refused (say why).",
  annotations: { readOnlyHint: false, destructiveHint: true },
  inputSchema: {
    type: "object",
    additionalProperties: false,
    required: ["source_text"],
    properties: {
      title: { type: "string", description: "The problem, as the owner named it." },
      redo_id: { type: "string", description: "A redo_id from list_redo_queue or from an option this tool returned." },
      source_text: { type: "string", description: "The owner's message, copied exactly." },
    },
  },

  async run(db, input) {
    const text = sourceText(input);
    if (!text) return NO_SOURCE;
    const id = idArg(input.redo_id);
    if (id === "bad") return refused("redo_id must be an id from list_redo_queue or an option this tool returned.", "invalid_input");
    const title = str(input.title);
    if (!id && !title) return ask("Which problem should come off the redo queue?");

    const { data, error } = await db.from("redo_queue").select(QUEUE_COLS);
    if (error) throw new Error("couldn't read the redo queue");
    const queue = (data ?? []) as Row[];
    let matches: Row[];
    if (id) {
      matches = queue.filter((r) => r.id === id);
      if (!matches.length) return refused("That redo_id isn't on the redo queue (already cleared, or a newer attempt replaced it). Nothing was changed.", "not_found");
    } else {
      // The owner's name, or the catalog problem it names (an alias), by exact name ignoring case.
      const hits = await lookup(db, title!);
      const names = new Set([title!.toLowerCase(), ...hits.map((h) => h.title.toLowerCase())]);
      matches = queue.filter((r) => names.has(String(r.title).toLowerCase()) || hits.some((h) => h.id === r.catalog_id));
      if (!matches.length) return refused(`${title} isn't on the redo queue. Nothing was changed.`, "not_found");
    }
    if (matches.length > 1) {
      const opts = matches.map((r) => `${r.title} (${fmtDay(String(r.logical_date))}) [redo_id ${r.id}]`);
      return ask(`"${title}" matches ${matches.length} redo items: ${opts.join("; ")}. Which one?`, opts);
    }
    const row = matches[0];
    return setRedo(db, row, false, REDO_CLEAR_TOOL, `Cleared ${row.title} from the redo queue.`);
  },
};

export const leetcodeTools: ConnectorTool[] = [logLeetcode, listRedoQueue, addToRedoQueue, clearRedoItem];
