// The Claude connector's recruiting writes (spec: tmp/builders/connector-spec-v2.md, slice 3):
// add_application, update_application_status and log_callback.
//
// Each writes through the same database functions TALOS chat's add_application,
// update_application and log_callback use (save_application, apply_application_reminder,
// update_application, log_callback, through the shared functions in lib/agent/tools/recruiting),
// logged as mcp:<tool>. Every write logs an actions row, whose id is the receipt's action_id,
// so undo_last works on it. Companies and applications are matched by exact name, ignoring
// case, as chat matches them; several matches are a needs_input whose options carry ids.

import { appliedStatus, statusOf } from "@/lib/applicationStatuses";
import { fmtDay } from "@/lib/date";
import { loadOwnerList } from "@/lib/loadOwnerList";
import { liveNames, type ListRow } from "@/lib/ownerLists";
import { applyReminder } from "@/lib/agent/tools/recruiting/applyReminder";
import { companyApps } from "@/lib/agent/tools/recruiting/companyApps";
import { roleMatches } from "@/lib/agent/tools/recruiting/roleMatches";
import { saveApplication } from "@/lib/agent/tools/recruiting/saveApplication";
import { saveCallback } from "@/lib/agent/tools/recruiting/saveCallback";
import { writeApplicationUpdate } from "@/lib/agent/tools/recruiting/writeApplicationUpdate";
import type { AppRow } from "@/lib/agent/tools/recruiting/AppRow";
import { ask, CONFIRM_TOKEN_PROP, confirmGate, dateConflict, dayArg, dayLabel, idArg, isOutcome, likePattern, noChange, sameName, NO_SOURCE, ownerDay, ownWords, refused, sourceText, str } from "./args";
import type { ConnectorDb, ConnectorTool, ToolOutcome } from "./types";
import { normalizeCapture } from "@/lib/capture/normalizeCapture";
import { readCaptureDuplicates } from "@/lib/capture/readCaptureDuplicates";

export const ADD_APPLICATION_TOOL = "mcp:add_application";
export const UPDATE_APPLICATION_TOOL = "mcp:update_application_status";
export const LOG_CALLBACK_TOOL = "mcp:log_callback";

const KINDS = ["OA", "Interview", "Recruiter"] as const;
const APP_COLS = "id, company, position, applied_date, status, resume_name, created_at, deleted_at";

const notInText = (what: string, v: string) =>
  refused(`"${v}" isn't in the owner's words, so it can't be saved as the ${what}. Pass it exactly as they wrote it.`, "not_in_source_text");

/** The owner's statuses (application_statuses), read on each call, or a thrown error when they can't be read. */
async function statusesOf(db: ConnectorDb): Promise<ListRow[]> {
  const list = await loadOwnerList(db, "status");
  if (!list) throw new Error("couldn't read application statuses");
  return list;
}

/**
 * A status the owner gave. It must be their words ("rejected", "OA stage"), and one of their
 * statuses, mapped the way chat maps it ("rejected" -> their name for Rejected). One they
 * don't have is refused, naming the ones there are.
 */
function statusArg(v: unknown, text: string, list: ListRow[]): string | null | ToolOutcome {
  const s = str(v);
  if (!s) return null;
  if (!ownWords(s, text)) return notInText("status", s);
  return statusOf(s, list) ?? refused(
    `"${s}" isn't one of the owner's application statuses. status must be one of: ${liveNames(list).join(", ")} ` +
      `(the owner adds statuses in TALOS, Applications). Nothing was saved.`,
    "bad_input",
  );
}

/** How an option names an application. Its id, passed back as application_id, picks exactly that one. */
/**
 * A position that is exactly the named role, for a write made without asking. One rule: the same
 * text after NFKC, trimming, case and runs of spaces, in any script. Chat's looser role words
 * ("SWE" ~ "SWE II", "SWE（東京）" ~ "SWE（大阪）") only ever suggest options picked by id.
 */
const norm = (s: string) => s.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
const exactRole = (position: string, role: string) => norm(position) === norm(role);

const appOption = (a: Pick<AppRow, "id" | "company" | "position" | "status" | "applied_date">) =>
  `${a.company}, ${a.position} (${a.status}, applied ${fmtDay(a.applied_date)}) [application_id ${a.id}]`;

// ---- add_application -----------------------------------------------------------------------

const addApplication: ConnectorTool = {
  name: "add_application",
  title: "Add job application",
  description:
    "Record a job application the owner has already sent ('applied to City Hospital for the night nurse role today'). Not for one they plan to send: that's a to-apply reminder. " +
    "company and position (the role) are both needed, as the owner wrote them: if they didn't name the role, ask them which one; no role is assumed. status defaults to Applied. " +
    "applied_date only when they named a day: turn 'yesterday' into YYYY-MM-DD by the 4am logical day; leave out for today. " +
    "If the company and role are on the to-apply list, that entry is checked off. " +
    "source_text is every message the owner sent about it, exactly as written. Returns saved (with a receipt), needs_input (ask its question; " +
    "call again with confirmed true and the question's confirm_token only if they say yes), or refused (say why). Never say it was saved unless the result is saved.",
  annotations: { readOnlyHint: false, destructiveHint: false },
  inputSchema: {
    type: "object",
    additionalProperties: false,
    required: ["company", "source_text"],
    properties: {
      company: { type: "string", description: "The company, as the owner wrote it." },
      position: { type: "string", description: "Needed: the role, as the owner wrote it. If they didn't say, ask them before calling; called without it, the tool asks which role." },
      applied_date: { type: "string", description: "YYYY-MM-DD, only when the owner named a day. Leave out for today." },
      status: { type: "string", description: "Only if the owner said one: one of their statuses (Applied, OA Stage, Interview, Offer, Rejected to start; they can rename these and add their own, and an unknown one is refused with the list). Defaults to Applied." },
      confirmed: { type: "boolean", description: "True only after the owner said yes to a question this tool asked." },
      confirm_token: CONFIRM_TOKEN_PROP,
      source_text: { type: "string", description: "Every message the owner sent about this, exactly as written, in order, one per line." },
    },
  },

  async run(db, input, { now }) {
    const text = sourceText(input);
    if (!text) return NO_SOURCE;
    const company = str(input.company);
    if (!company) return ask("Which company did you apply to?");
    if (!ownWords(company, text)) return notInText("company", company);
    // Kept out of the schema's required list so a client that omits it gets this question, not an error.
    const position = str(input.position);
    if (!position) return ask(`Which role did you apply for at ${company}?`);
    if (!ownWords(position, text)) return notInText("position", position);
    // The capture contract's rules (blank, 300 characters), the same as every other path.
    const capture = normalizeCapture({ employer: company, role: position }, "mcp");
    if (!capture.ok) return refused(`${capture.error} Nothing was saved.`, "bad_input");
    const statuses = await statusesOf(db);
    const applied = appliedStatus(statuses);
    const status = statusArg(input.status, text, statuses) ?? applied;
    if (isOutcome(status)) return status;

    const { today } = await ownerDay(db, now);
    const date = dayArg(input.applied_date, today, 365, 0, "applied_date");
    if (isOutcome(date)) return date;
    const conflict = dateConflict(date, text);
    if (conflict) return conflict;

    // One rule for confirming (confirmGate): every effect the owner should approve goes into one
    // question, recomputed on every call; its token, tied to the duplicate and the entries it
    // closes, is the only yes to it.
    const questions: string[] = [];
    // Contract §3: the same employer and role in Applications, on any day, may be the same job, so the
    // owner decides. A to-apply match isn't one: it's the entry checked off below.
    const found = await readCaptureDuplicates(db, capture.capture);
    if (!found) throw new Error("couldn't read applications");
    const dupIds = found.filter((m) => m.kind === "application").map((m) => m.id);
    const dups = dupIds.length ? await db.from("applications").select(APP_COLS).in("id", dupIds) : null;
    if (dups?.error) throw new Error("couldn't read applications");
    const same = [...(dups?.data ?? [])].sort((a, b) => String(b.applied_date).localeCompare(String(a.applied_date)));
    if (same.length) {
      questions.push(
        `${same.map((a) => `${a.company} ${a.position} is already in Applications (${a.status}, applied ${fmtDay(a.applied_date)})`).join("; ")}; ` +
          `this adds a second one.`,
      );
    }

    // The company's open to-apply entries. Same role and Applied: check that entry off instead of
    // adding a second row (chat's rule, through apply_application_reminder).
    const rems = await db.from("open_application_reminders").select("id, company, position").ilike("company", likePattern(company));
    if (rems.error) throw new Error("couldn't read the to-apply list");
    const open = (rems.data ?? []).filter((r) => sameName(r.company, company));
    const reminder = status === applied ? open.find((r) => sameName(r.position, position)) ?? null : null;
    // Any insert closes every entry close_apply_reminders matches (each one for the same role, or the
    // company's only entry) and moves their saved resumes onto the new application. (At most one job
    // description is carried over, so the question promises none.) Entries closed beyond the one
    // being checked off are part of the question.
    const sameRoleOpen = open.filter((r) => sameName(r.position, position));
    const closes = sameRoleOpen.length ? sameRoleOpen : open.length === 1 ? open : [];
    const extra = closes.filter((r) => r.id !== reminder?.id);
    if (extra.length) {
      questions.push(
        `Saving it will also check off ${extra.map((r) => `"apply to ${r.company} ${r.position}"`).join(", ")} on the to-apply list ` +
          `and move its saved resumes onto this application.`,
      );
    }
    // When there's a question, it names the entry being checked off too, so the yes covers every entry the save closes.
    if (questions.length && reminder) questions.push(`It checks off "apply to ${reminder.company} ${reminder.position}" on the to-apply list.`);
    const checkOff = reminder ? `It checks off "apply to ${reminder.company} ${reminder.position}" on the to-apply list. ` : "";
    const gate = confirmGate(input, "add_application", questions.length ? `${questions.join(" ")} Save ${company} ${position} anyway?` : null, {
      company, position, date, status, duplicate: same[0]?.id ?? null, duplicates: same.map((a) => a.id).sort(), checks_off: reminder?.id ?? null, closes: closes.map((r) => r.id).sort(),
    }, `${checkOff}Save ${company} ${position} (${status}), applied ${dayLabel(date)}?`);
    if (gate) return gate;

    let out = reminder ? await applyReminder(db, { id: reminder.id!, date }, ADD_APPLICATION_TOOL) : null;
    const checkedOff = out?.status === "saved" && !!out.row;
    // The entry closed meanwhile (or there's none): record it normally.
    if (!checkedOff) {
      out = await saveApplication(db, { company, position, applied_date: date, status }, ADD_APPLICATION_TOOL);
    }
    if (out?.status !== "saved" || !out.row) throw new Error("save_application failed");
    const row = out.row;
    const day = String(row.applied_date);
    // Every entry the database closed with this save: the checked-off one and the rest it matched.
    const closed = closes.filter((r) => checkedOff || r.id !== reminder?.id);
    return {
      status: "saved",
      receipt: {
        summary: `Saved application: ${row.company}, ${row.position} (${row.status}, applied ${dayLabel(day)}).` +
          (closed.length ? ` Checked off ${closed.map((r) => `"apply to ${r.company} ${r.position}"`).join(", ")} on the to-apply list.` : ""),
        closed_reminders: closed.map((r) => r.id),
        table: "applications",
        row_id: String(row.id),
        logical_date: day,
        action_id: out.action_id ?? null,
        company: String(row.company),
        position: String(row.position),
        status: String(row.status),
        applied_date: day,
        checked_off_reminder: checkedOff ? reminder!.id : null,
        possible_duplicate_of: same.map((a) => String(a.id)),
      },
    };
  },
};

// ---- update_application_status -------------------------------------------------------------

const updateApplicationStatus: ConnectorTool = {
  name: "update_application_status",
  title: "Change application status",
  description:
    "Change an existing application's status ('Roblox rejected me', 'Stripe moved me to the OA stage'). Not for new applications, and not for logging the OA or interview itself (log_callback). " +
    "company matches the owner's applications by exact name, ignoring case; which is the role when the owner named one ('Google ML'). " +
    "status in the owner's word ('rejected' is Rejected): one of their statuses, which they can rename and add to in TALOS; an unknown one is refused with the list. source_text is the owner's exact words. Returns saved (with a receipt: from and to), " +
    "needs_input (when it lists options, show the owner the company, role and date, then call again with application_id set to the id in the one they pick), or refused (say why).",
  annotations: { readOnlyHint: false, destructiveHint: true },
  inputSchema: {
    type: "object",
    additionalProperties: false,
    required: ["status", "source_text"],
    properties: {
      company: { type: "string", description: "The company, as the owner wrote it." },
      which: { type: "string", description: "The role, when the owner named one, e.g. 'ML'. Leave out otherwise." },
      status: { type: "string", description: "The new status, in the owner's word." },
      application_id: { type: "string", description: "The application_id from an option this tool returned, once the owner picks it." },
      source_text: { type: "string", description: "The owner's message, copied exactly." },
    },
  },

  async run(db, input) {
    const text = sourceText(input);
    if (!text) return NO_SOURCE;
    const statuses = await statusesOf(db);
    const status = statusArg(input.status, text, statuses);
    if (isOutcome(status)) return status;
    if (!status) return ask("What's the application's new status?", liveNames(statuses));
    const id = idArg(input.application_id);
    if (id === "bad") return refused("application_id must be an id from an option this tool returned.", "invalid_input");

    let app: AppRow;
    if (id) {
      const { data, error } = await db.from("applications").select(APP_COLS).eq("id", id).is("deleted_at", null).maybeSingle();
      if (error) throw new Error("couldn't read applications");
      if (!data) return refused("No application has that application_id. Nothing was changed.", "not_found");
      app = data as AppRow;
    } else {
      const company = str(input.company);
      if (!company) return ask("Which company's application?");
      const { data, error } = await companyApps(db, likePattern(company));
      if (error) throw new Error("couldn't read applications");
      const apps = (data ?? []).filter((a) => sameName(a.company, company));
      if (!apps.length) return refused(`No application for ${company} in TALOS. Nothing was changed.`, "not_found");
      // One rule: the connector writes on its own only to the one application it can't mistake:
      // the company's only application when no role is named, or the only one whose position is
      // exactly the named role. Anything else is the owner's pick by id: the applications whose
      // position has every word of the role (chat's prefix match: "SWE I" ~ "SWE II"), else all.
      const which = str(input.which);
      const role = which ? ownWords(which, text) : null;
      if (which && !role) return notInText("role", which);
      const exact = role ? apps.filter((a) => exactRole(a.position, role)) : apps;
      if (exact.length === 1) app = exact[0];
      else {
        const close = role && !exact.length ? apps.filter((a) => roleMatches(a.position, role)) : exact;
        const options = close.length ? close : apps;
        const lead = role && !exact.length ? `No ${company} application is exactly "${role}".` : `${company} has ${options.length} applications.`;
        return ask(`${lead} ${options.map(appOption).join("; ")}. Which one?`, options.map(appOption));
      }
    }

    const base = {
      table: "applications", row_id: app.id, logical_date: app.applied_date,
      company: app.company, position: app.position, applied_date: app.applied_date, from: app.status, to: status,
    };
    // Already in that status (a retry, or the owner repeating it): nothing is written.
    if (app.status === status) return noChange(`${app.company} ${app.position} is already ${status}.`);
    const out = await writeApplicationUpdate(db, {
      id: app.id, company: app.company, position: app.position, applied_date: app.applied_date, status, resume_name: app.resume_name,
    }, UPDATE_APPLICATION_TOOL);
    if (out?.status === "not_found") return refused(`${app.company} ${app.position} was removed meanwhile. Nothing was changed.`, "not_found");
    if (out?.status !== "saved" || !out.row) throw new Error("update_application failed");
    return {
      status: "saved",
      receipt: { ...base, summary: `${app.company} ${app.position} application: ${app.status} → ${status}.`, action_id: out.action_id ?? null },
    };
  },
};

// ---- log_callback --------------------------------------------------------------------------

const logCallback: ConnectorTool = {
  name: "log_callback",
  title: "Log callback",
  description:
    "Log a recruiter call, online assessment (OA) or interview with a company, with its score and outcome if the owner gave them ('TikTok OA 508/600', 'Stripe onsite went okay'). " +
    "Not for application status changes (update_application_status). kind is OA, Interview or Recruiter. score, outcome and debrief (the owner's own words on how it went) " +
    "are copied exactly from their words, never reworded. date only when they named a day (YYYY-MM-DD by the 4am logical day; a future day for one that's scheduled); leave out for today. " +
    "source_text is every message the owner sent about it, exactly as written. Returns saved (with a receipt), needs_input (ask its question; " +
    "call again with confirmed true and the question's confirm_token only if they say yes), or refused (say why).",
  annotations: { readOnlyHint: false, destructiveHint: false },
  inputSchema: {
    type: "object",
    additionalProperties: false,
    required: ["company", "source_text"],
    properties: {
      company: { type: "string", description: "The company, as the owner wrote it." },
      kind: { type: "string", enum: [...KINDS], description: "OA = online assessment (CodeSignal, HackerRank). Recruiter = recruiter call." },
      score: { type: "string", description: "The score exactly as written, e.g. '508/600'. Leave out if none." },
      outcome: { type: "string", description: "Only if the owner states one ('rejected', 'moved on'), exactly as written." },
      debrief: { type: "string", description: "The owner's own words about how it went, copied exactly. Leave out if none." },
      date: { type: "string", description: "YYYY-MM-DD, only when the owner named a day. Leave out for today." },
      confirmed: { type: "boolean", description: "True only after the owner said yes to a question this tool asked." },
      confirm_token: CONFIRM_TOKEN_PROP,
      source_text: { type: "string", description: "Every message the owner sent about this, exactly as written, in order, one per line." },
    },
  },

  async run(db, input, { now }) {
    const text = sourceText(input);
    if (!text) return NO_SOURCE;
    const company = str(input.company);
    if (!company) return ask("Which company was it with?");
    if (!ownWords(company, text)) return notInText("company", company);
    if (input.kind == null || input.kind === "") return ask(`Was the ${company} callback an OA, an interview or a recruiter call?`, [...KINDS]);
    const kind = KINDS.find((k) => k === input.kind);
    if (!kind) return refused("kind must be OA, Interview or Recruiter.", "invalid_input");
    // The owner's words, verbatim: their spelling, never the caller's rewording.
    const words: Record<"score" | "outcome" | "debrief", string | null> = { score: null, outcome: null, debrief: null };
    for (const k of ["score", "outcome", "debrief"] as const) {
      const v = input[k];
      if (typeof v !== "string" || !v.trim()) continue;
      words[k] = ownWords(v, text);
      if (!words[k]) return notInText(k, v.trim());
    }

    const { today } = await ownerDay(db, now);
    const date = dayArg(input.date, today, 60, 365);
    if (isOutcome(date)) return date;
    const conflict = dateConflict(date, text);
    if (conflict) return conflict;

    // The same company, kind and day already logged looks like a retry: ask before a second row.
    const dupRead = await db.from("callbacks").select("id, company, kind, logical_date").is("deleted_at", null)
      .ilike("company", likePattern(company)).eq("kind", kind).eq("logical_date", date);
    if (dupRead.error) throw new Error("couldn't read callbacks");
    const dup = (dupRead.data ?? []).filter((c) => sameName(c.company, company));
    const gate = confirmGate(input, "log_callback", dup.length ? `A ${dup[0].company} ${kind} is already logged for ${fmtDay(date)}. Log another?` : null,
      { date, company, kind, ...words, duplicates: dup.map((c) => c.id).sort() }, `Log ${company} ${kind}, ${dayLabel(date)}?`);
    if (gate) return gate;

    const out = await saveCallback(db, { date, company, kind, ...words }, LOG_CALLBACK_TOOL);
    if (out?.status !== "saved" || !out.row) throw new Error("log_callback failed");
    const row = out.row;
    const day = String(row.logical_date);
    const noApp = out.has_application === false;
    return {
      status: "saved",
      receipt: {
        summary: `Logged ${row.company} ${row.kind}${row.score ? ` ${row.score}` : ""}, ${dayLabel(day)}.` +
          (noApp ? ` There's no ${row.company} application in TALOS yet; add_application can add one if the owner wants.` : ""),
        table: "callbacks",
        row_id: String(row.id),
        logical_date: day,
        action_id: out.action_id ?? null,
        company: String(row.company),
        kind: String(row.kind),
        score: (row.score as string | null) ?? null,
        outcome: (row.outcome as string | null) ?? null,
        has_application: !noApp,
      },
    };
  },
};

export const recruitingTools: ConnectorTool[] = [addApplication, updateApplicationStatus, logCallback];
