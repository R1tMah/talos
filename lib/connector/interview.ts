// The Claude connector's interview-day tools (spec: tmp/builders/connector-spec-v2.md, slice 3, 5.10):
// interview_day_sheet (read) and add_callback_note (write).
//
// interview_day_sheet gathers what TALOS has on one company, all read from saved rows and
// returned as saved: the application, its job description verbatim (Resume Studio, applications.
// job_description), the resume files saved with it (list_resume_files, the Resume row's own
// rule), the company's callbacks with their debriefs and comment threads, open to-apply entries,
// practice over the last 7 logical days as counts only, and any Watch calendar event naming it.
// Anything missing says "none saved". It never reads journals, Future letters, Finances data or
// a mock's graded answers, and the server adds no prediction, grade or advice of its own.
//
// add_callback_note adds the owner's words, verbatim, as a comment on a callback's thread
// (add_callback_update, the Callbacks tab's write; the debrief itself is left as it is). Its
// actions row makes it undoable.

import { addDays, fmtDay, logicalDateIn } from "@/lib/date";
import { rpc } from "@/lib/agent/tools";
import { dayIn } from "@/lib/watch/calendarDays";
import type { CalendarSnap } from "@/lib/watch/types";
import { ask, idArg, likePattern, NO_SOURCE, NONE, ownerDay, ownWords, refused, sameName, sourceText, str } from "./args";
import type { ConnectorTool } from "./types";

export const CALLBACK_NOTE_TOOL = "mcp:add_callback_note";

/** The practice window: the 7 logical days ending today, as the weekly email counts a week. */
const PRACTICE_DAYS = 7;
/** Interviews tabs whose mocks are notes: the kind, and what the sheet calls them. */
const MOCK_NOTES = { sysdesign: "system_design", aiassisted: "ai_assisted" } as const;

type Row = Record<string, unknown>;
const orNone = (v: unknown) => (v == null || (typeof v === "string" && !v.trim()) ? NONE : v);
const count = (n: number) => (n > 0 ? n : NONE);

const appOption = (a: Row) =>
  `${a.company}, ${a.position} (${a.status}, applied ${fmtDay(String(a.applied_date))}) [application_id ${a.id}]`;

const APP_COLS = "id, company, position, status, applied_date, resume_name, job_description";
const CALLBACK_COLS = "id, company, logical_date, kind, score, outcome, debrief, created_at";

// ---- interview_day_sheet -------------------------------------------------------------------

const interviewDaySheet: ConnectorTool = {
  name: "interview_day_sheet",
  title: "Interview-day sheet",
  description:
    "Everything TALOS has saved on one company before an interview ('I've got Stripe tomorrow'): the application (role, status, applied date), " +
    "the job description exactly as saved, the resume files saved with it (name and date), the company's callbacks (dates, scores, outcomes, debriefs and thread notes), " +
    "open to-apply entries, practice in the last 7 days as counts (LeetCode, mocks by type), and any Watch calendar event naming the company. " +
    "company matches applications and callbacks by exact name, ignoring case; leave it out to use the next interview (an Interview callback dated today or later). Anything missing says \"none saved\". " +
    "Returns ok with the sheet, needs_input (when it lists options: for applications, call again with application_id set to the id in the one the owner picks; " +
    "for company names, call again with company set to it), or refused (say why). Report what it returns; it has no predictions, grades or advice, and adds none.",
  annotations: { readOnlyHint: true, destructiveHint: false },
  inputSchema: {
    type: "object",
    additionalProperties: false,
    properties: {
      company: { type: "string", description: "The company, as the owner wrote it. Leave out for the next upcoming interview." },
      application_id: { type: "string", description: "The application_id from an option this tool returned, once the owner picks it." },
    },
  },

  async run(db, input, { now }) {
    const { today, timezone } = await ownerDay(db, now);
    const appId = idArg(input.application_id);
    if (appId === "bad") return refused("application_id must be an id from an option this tool returned.", "invalid_input");

    // Which company: the picked application's, the one named, or the next interview's (kind Interview, dated today or later).
    let company = str(input.company);
    let app: Row | null = null;
    let next: Row | null = null;
    if (appId) {
      const { data, error } = await db.from("applications").select(APP_COLS).eq("id", appId).is("deleted_at", null).maybeSingle();
      if (error) throw new Error("couldn't read applications");
      if (!data) return refused("No application has that application_id.", "not_found");
      app = data as Row;
      company = String(app.company);
    } else if (!company) {
      const { data, error } = await db.from("callbacks").select(CALLBACK_COLS).is("deleted_at", null).eq("kind", "Interview").gte("logical_date", today).order("logical_date");
      if (error) throw new Error("couldn't read callbacks");
      const upcoming = (data ?? []) as Row[];
      if (!upcoming.length) return ask("No interview is dated today or later in TALOS. Which company is the interview with?");
      const first = upcoming.filter((c) => c.logical_date === upcoming[0].logical_date);
      const names = [...new Map(first.map((c) => [String(c.company).trim().toLowerCase(), String(c.company).trim()])).values()];
      if (names.length > 1) return ask(`${names.length} companies have an interview on ${fmtDay(String(first[0].logical_date))}: ${names.join(", ")}. Which one?`, names);
      company = names[0];
      next = first[0];
    }
    const name = company!;

    const [apps, callbacks, reminders, isOwner] = await Promise.all([
      app ? Promise.resolve({ data: [app], error: null }) : db.from("applications").select(APP_COLS).is("deleted_at", null).ilike("company", likePattern(name)).order("applied_date", { ascending: false }),
      db.from("callbacks").select(CALLBACK_COLS).is("deleted_at", null).ilike("company", likePattern(name)).order("logical_date"),
      db.from("open_application_reminders").select("id, company, position, noted_date").ilike("company", likePattern(name)),
      db.rpc("is_owner"),
    ]);
    // Behavioral Mocks are the owner's alone (lib/ownerOnlyTabs.ts): anyone else's sheet never reads or mentions them. Unread counts as not the owner.
    const owner = !isOwner.error && isOwner.data === true;
    if (apps.error || callbacks.error || reminders.error) throw new Error("couldn't read the company's records");
    const mine = (rows: unknown) => ((rows ?? []) as Row[]).filter((r) => sameName(r.company, name));
    const appRows = mine(apps.data);
    const cbRows = mine(callbacks.data);
    const remRows = mine(reminders.data);
    if (appRows.length > 1) {
      return ask(`${name} has ${appRows.length} applications: ${appRows.map(appOption).join("; ")}. Which one is the interview for?`, appRows.map(appOption));
    }
    if (!appRows.length && !cbRows.length && !remRows.length) {
      return refused(`TALOS has no application, callback or to-apply entry for ${name}.`, "not_found");
    }
    app = appRows[0] ?? null;

    const from = addDays(today, -(PRACTICE_DAYS - 1));
    const [files, threads, lc, mocks, mockNotes, cal] = await Promise.all([
      app ? db.rpc("list_resume_files", { p_application_id: String(app.id), p_reminder_id: null as unknown as string }) : Promise.resolve({ data: [], error: null }),
      cbRows.length
        ? db.from("callback_updates").select("id, callback_id, parent_id, body, created_at").is("deleted_at", null).in("callback_id", cbRows.map((c) => String(c.id))).order("created_at")
        : Promise.resolve({ data: [], error: null }),
      db.rpc("leetcode_counts", { p_from: from, p_to: today }),
      // Behavioral mocks: sessions only (never their answers or grades), by the logical day they were made.
      !owner ? Promise.resolve({ data: [], error: null }) : db.from("mock_sessions").select("id, created_at").is("deleted_at", null).gte("created_at", new Date(Date.parse(`${from}T00:00:00Z`) - 86_400_000).toISOString()),
      // System design and AI-assisted mocks are notes: ids and kinds only, never their text.
      db.from("notes").select("id, kind, logical_date").is("deleted_at", null).in("kind", Object.keys(MOCK_NOTES)).gte("logical_date", from).lte("logical_date", today),
      db.from("watch_sources").select("data").eq("kind", "calendar").eq("enabled", true),
    ]);
    if (files.error || threads.error || lc.error || mocks.error || mockNotes.error || cal.error) throw new Error("couldn't read the sheet's records");

    // The resume files saved with the application (list_resume_files), newest first, each as what it is:
    // an attached PDF, or a LaTeX snapshot saved from the builder. TALOS keeps no "sent" mark, so they
    // aren't called sent; the application's resume_name is the name the owner recorded for it.
    const resumes = ((files.data ?? []) as Row[]).map((f) => ({
      type: f.pdf_name ? "PDF" : "LaTeX snapshot",
      file_name: f.pdf_name ? String(f.pdf_name) : NONE,
      saved_on: logicalDateIn(timezone, new Date(String(f.created_at))),
    }));

    const notesBy = new Map<string, Row[]>();
    for (const u of (threads.data ?? []) as Row[]) notesBy.set(String(u.callback_id), [...(notesBy.get(String(u.callback_id)) ?? []), u]);
    const cbs = cbRows.map((c) => {
      const thread = notesBy.get(String(c.id)) ?? [];
      return {
        callback_id: String(c.id),
        date: orNone(c.logical_date),
        kind: String(c.kind),
        score: orNone(c.score),
        outcome: orNone(c.outcome),
        debrief: orNone(c.debrief),
        notes: thread.length ? thread.map((u) => ({ body: String(u.body), added_on: logicalDateIn(timezone, new Date(String(u.created_at))), reply: u.parent_id != null })) : NONE,
      };
    });

    const lcCounts = Object.fromEntries(((lc.data ?? []) as { dimension: string; key: string; n: number }[])
      .filter((r) => r.key === "all").map((r) => [r.dimension, Number(r.n)]));
    const inWindow = (d: string) => d >= from && d <= today;
    const behavioral = ((mocks.data ?? []) as Row[]).filter((m) => inWindow(logicalDateIn(timezone, new Date(String(m.created_at))))).length;
    const byKind = (k: string) => ((mockNotes.data ?? []) as Row[]).filter((n) => n.kind === k).length;
    const practice = {
      from, to: today,
      leetcode_attempts: count(lcCounts.attempts ?? 0),
      leetcode_problems: count(lcCounts.problems ?? 0),
      mocks: { ...(owner ? { behavioral: count(behavioral) } : {}), system_design: count(byKind("sysdesign")), ai_assisted: count(byKind("aiassisted")) },
    };

    // Calendar: upcoming events in the Watch snapshot whose title names the company.
    const events: Row[] = [];
    for (const s of (cal.data ?? []) as { data: unknown }[]) {
      const snap = s.data as CalendarSnap | null;
      for (const e of snap?.events ?? []) {
        if (!ownWords(name, e.title)) continue;
        const day = e.allDay ? e.start : dayIn(snap!.timezone, new Date(e.start));
        if (day < today) continue;
        events.push({
          title: e.title, day,
          time: e.allDay ? null : new Date(e.start).toLocaleTimeString("en-US", { timeZone: snap!.timezone, hour: "numeric", minute: "2-digit" }),
          calendar: e.calendar, location: e.location ?? NONE, link: e.link,
        });
      }
    }
    events.sort((a, b) => String(a.day).localeCompare(String(b.day)));

    const companyName = String(app?.company ?? cbRows[0]?.company ?? remRows[0]?.company ?? name);
    const data: Record<string, unknown> = {
      company: companyName,
      ...(next ? { next_interview: { callback_id: String(next.id), date: next.logical_date, kind: next.kind } } : {}),
      application: app
        ? { application_id: String(app.id), talos_page: `/tabs/applications/${app.id}`, position: app.position, status: app.status, applied_date: app.applied_date, resume_name: orNone(app.resume_name) }
        : NONE,
      job_description: app ? orNone(app.job_description) : NONE,
      resume_files: resumes.length ? resumes : NONE,
      callbacks: cbs.length ? cbs : NONE,
      apply_reminders: remRows.length ? remRows.map((r) => ({ position: r.position, noted_date: r.noted_date })) : NONE,
      practice_last_7_days: practice,
      calendar: events.length ? events : NONE,
    };
    const parts = [
      app ? `${companyName}: ${app.position} application (${app.status}, applied ${fmtDay(String(app.applied_date))}).` : `${companyName}: no application saved.`,
      `Job description: ${data.job_description === NONE ? NONE : "saved"}.`,
      `Resume files: ${resumes.length || NONE}.`,
      `Callbacks: ${cbs.length || NONE}.`,
      `LeetCode attempts in the last 7 days: ${practice.leetcode_attempts}.`,
      `Calendar events: ${events.length || NONE}.`,
    ];
    data.summary = parts.join(" ");
    return { status: "ok", data };
  },
};

// ---- add_callback_note ---------------------------------------------------------------------

const addCallbackNote: ConnectorTool = {
  name: "add_callback_note",
  title: "Add callback note",
  description:
    "Save a debrief or prep note the owner wrote onto one of their callbacks, as a comment on its thread (the callback's own debrief is left as it is). " +
    "The note is saved exactly as the owner wrote it: pass note as their exact words, or leave it out to save all of source_text. Find the callback by callback_id " +
    "(from interview_day_sheet or an option this tool returned), or by company (exact name, ignoring case) and optionally kind. " +
    "Returns saved (with a receipt), needs_input (when it lists callbacks, show the company, kind and date, then call again with callback_id set to the id in the one they pick), or refused (say why).",
  annotations: { readOnlyHint: false, destructiveHint: false },
  inputSchema: {
    type: "object",
    additionalProperties: false,
    required: ["source_text"],
    properties: {
      callback_id: { type: "string", description: "The callback_id from interview_day_sheet or an option this tool returned." },
      company: { type: "string", description: "The company, as the owner wrote it." },
      kind: { type: "string", enum: ["OA", "Interview", "Recruiter"], description: "Narrows a company's callbacks to one kind." },
      note: { type: "string", description: "The note, copied exactly from the owner's words. Leave out to save all of source_text." },
      source_text: { type: "string", description: "The owner's message, copied exactly." },
    },
  },

  async run(db, input) {
    const text = sourceText(input);
    if (!text) return NO_SOURCE;
    // The owner's exact words: the span they wrote, or the whole message.
    let body = text;
    const noteIn = typeof input.note === "string" && input.note.trim() ? input.note : null;
    if (noteIn) {
      const said = ownWords(noteIn, text);
      if (!said) return refused("note must be the owner's own words, copied exactly from source_text.", "not_in_source_text");
      body = said;
    }
    const id = idArg(input.callback_id);
    if (id === "bad") return refused("callback_id must be an id from interview_day_sheet or an option this tool returned.", "invalid_input");

    let cb: Row;
    if (id) {
      const { data, error } = await db.from("callbacks").select(CALLBACK_COLS).eq("id", id).is("deleted_at", null).maybeSingle();
      if (error) throw new Error("couldn't read callbacks");
      if (!data) return refused("No callback has that callback_id. Nothing was saved.", "not_found");
      cb = data as Row;
    } else {
      const company = str(input.company);
      if (!company) return ask("Which callback is the note for (company, and OA, interview or recruiter call)?");
      let q = db.from("callbacks").select(CALLBACK_COLS).is("deleted_at", null).ilike("company", likePattern(company));
      if (typeof input.kind === "string" && input.kind) q = q.eq("kind", input.kind);
      const { data, error } = await q.order("logical_date", { ascending: false });
      if (error) throw new Error("couldn't read callbacks");
      const rows = ((data ?? []) as Row[]).filter((c) => sameName(c.company, company));
      if (!rows.length) return refused(`No ${company}${input.kind ? ` ${input.kind}` : ""} callback in TALOS. Nothing was saved.`, "not_found");
      if (rows.length > 1) {
        const opts = rows.map((c) => `${c.company} ${c.kind}, ${c.logical_date ? fmtDay(String(c.logical_date)) : "no date"} [callback_id ${c.id}]`);
        return ask(`${company} has ${rows.length} callbacks: ${opts.join("; ")}. Which one is the note for?`, opts);
      }
      cb = rows[0];
    }

    const out = await rpc(db, "add_callback_update", { p_callback_id: cb.id, p_body: body, p_parent_id: null, p_tool: CALLBACK_NOTE_TOOL });
    if (out?.status === "not_found") return refused(`That ${cb.company} ${cb.kind} was removed meanwhile. Nothing was saved.`, "not_found");
    if (out?.status !== "saved" || !out.row) throw new Error("add_callback_update failed");
    const when = cb.logical_date ? `, ${fmtDay(String(cb.logical_date))}` : "";
    return {
      status: "saved",
      receipt: {
        summary: `Added a note to ${cb.company} ${cb.kind}${when}.`,
        table: "callback_updates",
        row_id: String(out.row.id),
        logical_date: (cb.logical_date as string | null) ?? null,
        action_id: out.action_id ?? null,
        callback_id: String(cb.id),
        body: String(out.row.body),
      },
    };
  },
};

export const interviewTools: ConnectorTool[] = [interviewDaySheet, addCallbackNote];
