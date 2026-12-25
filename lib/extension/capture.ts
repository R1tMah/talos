// What /api/extension/capture and /api/extension/undo do, after the token check.
// Spec: builders/extension/spec.md ("Send this job to TALOS").
//
// Code decides everything here: the request is checked field by field through the capture
// normalizer, duplicates are found by the capture rule (docs/recruiting/capture-contract.md §3:
// the same link, or the same company and role, among live applications and open to-apply
// items), and the writes go through the functions chat uses, wrapped so one capture is one
// transaction with one action_id for Undo (20261201100000_extension.sql). The owner's text is
// passed on exactly as sent. Location and employment type (extension 0.4.0) follow as a second
// write linked to the capture, so the same Undo takes them back.
//
// Privacy: job descriptions are never logged, never echoed back, never put in an error.

import { createHash } from "node:crypto";
import { findCaptureDuplicates } from "@/lib/capture/findCaptureDuplicates";
import { loadDuplicateCandidates } from "@/lib/capture/loadDuplicateCandidates";
import { normalizeCapture } from "@/lib/capture/normalizeCapture";
import type { ExtensionDb } from "./token";

/** Who the actions log records as the writer. extension_undo only undoes these. */
export const EXTENSION_TOOL = "extension";

export type CaptureAction = "to_apply" | "applied";

export interface CaptureInput {
  action: CaptureAction;
  company: string;
  role: string;
  url: string;
  job_description: string;
  /** Sent from extension 0.4.0; '' from older ones. */
  location: string;
  employment_type: string;
  reminder_date: string | null;
  /** The open to-apply item the owner picked: the save goes onto it, with no matching by link or name. */
  to_apply_id: string | null;
  /** The reminder a confirm_reminder answer showed, sent back with "Replace": it's replaced only if it's still that one, with that date. */
  confirm_replace_reminder: { id: string; due_date: string | null } | null;
  /** The "already saved" row the owner chose to update, as it was shown: updated only if it's still that row, in that state. */
  update_existing_description: { id: string; description_version: string } | null;
  /** Sent with an answer to a reminder question: the to-apply item it was about (confirm_reminder's to_apply_id). */
  expected_to_apply_id: string | null;
}

export type Validated = { ok: true; input: CaptureInput } | { ok: false; error: string };

const isDate = (s: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};

/**
 * Checks a capture request. Company, role, link, description, location and employment type go
 * through normalizeCapture, as every capture path's do: trimmed, the description kept exactly.
 */
export function validateCapture(body: unknown): Validated {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, error: "Send a JSON object." };
  const b = body as Record<string, unknown>;
  if (b.action !== "to_apply" && b.action !== "applied") return { ok: false, error: "action must be to_apply or applied." };
  const n = normalizeCapture(
    { employer: b.company, role: b.role, url: b.url, description: b.job_description, location: b.location, employmentType: b.employment_type },
    "extension",
  );
  if (!n.ok) return { ok: false, error: n.error };
  const c = n.capture;
  let reminder: string | null = null;
  if (b.reminder_date != null && b.reminder_date !== "") {
    if (typeof b.reminder_date !== "string" || !isDate(b.reminder_date)) return { ok: false, error: "reminder_date must be a date (YYYY-MM-DD)." };
    reminder = b.reminder_date;
  }
  const picked = b.to_apply_id ?? null;
  if (picked !== null && (typeof picked !== "string" || !UUID.test(picked))) return { ok: false, error: "to_apply_id must be an id." };
  let replace: CaptureInput["confirm_replace_reminder"] = null;
  if (b.confirm_replace_reminder != null) {
    const r = b.confirm_replace_reminder as Record<string, unknown>;
    if (typeof r !== "object" || typeof r.id !== "string" || !UUID.test(r.id) || !(r.due_date === null || (typeof r.due_date === "string" && isDate(r.due_date)))) {
      return { ok: false, error: "confirm_replace_reminder must be the reminder shown: { id, due_date }." };
    }
    replace = { id: r.id, due_date: r.due_date as string | null };
  }
  let update: CaptureInput["update_existing_description"] = null;
  if (b.update_existing_description != null) {
    const u = b.update_existing_description as Record<string, unknown>;
    if (typeof u !== "object" || typeof u.id !== "string" || !UUID.test(u.id) || typeof u.description_version !== "string" || !/^[0-9a-f]{32}$/.test(u.description_version)) {
      return { ok: false, error: "update_existing_description must be the row shown: { id, description_version }." };
    }
    update = { id: u.id, description_version: u.description_version };
  }
  const expected = b.expected_to_apply_id ?? null;
  if (expected !== null && (typeof expected !== "string" || !UUID.test(expected))) return { ok: false, error: "expected_to_apply_id must be an id." };
  // A replace approval only exists as an answer about one to-apply item.
  if (replace && !expected) return { ok: false, error: "confirm_replace_reminder needs expected_to_apply_id." };
  return {
    ok: true,
    input: {
      action: b.action,
      company: c.employer,
      role: c.role,
      url: c.url,
      job_description: c.description,
      location: c.location,
      employment_type: c.employmentType,
      reminder_date: reminder,
      to_apply_id: picked as string | null,
      confirm_replace_reminder: replace,
      update_existing_description: update,
      expected_to_apply_id: expected as string | null,
    },
  };
}

/** A live row the capture may duplicate, with what an approval to update its description needs. */
export interface Match {
  kind: "application" | "to_apply";
  id: string;
  company: string;
  position: string;
  same_link: boolean;
  has_description: boolean;
  /** md5 of the stored description, so an approval can tell it hasn't changed since it was shown. */
  description_version: string;
}

export type Decision =
  | { kind: "exists"; match: Match }
  | { kind: "new_to_apply" }
  | { kind: "apply_to_apply"; match: Match }
  | { kind: "new_application" };

/** Same link first, then applications before to-apply items, then the order given. */
const best = (ms: Match[]) =>
  [...ms].sort((a, b) => Number(b.same_link) - Number(a.same_link) || Number(b.kind === "application") - Number(a.kind === "application"))[0];

/**
 * What a capture does, from the live matches:
 * - Add to to-apply: any match is "already saved".
 * - Mark applied: a matching application is "already saved"; otherwise a matching to-apply
 *   item is moved to applied; otherwise a new application.
 */
export function decide(action: CaptureAction, matches: Match[]): Decision {
  if (action === "to_apply") return matches.length ? { kind: "exists", match: best(matches) } : { kind: "new_to_apply" };
  // The same link is the stronger match: it decides before any company-and-role match does.
  const linked = matches.filter((m) => m.same_link);
  if (linked.length) matches = linked;
  const apps = matches.filter((m) => m.kind === "application");
  if (apps.length) return { kind: "exists", match: best(apps) };
  const items = matches.filter((m) => m.kind === "to_apply");
  if (items.length) return { kind: "apply_to_apply", match: best(items) };
  return { kind: "new_application" };
}

export interface Outcome {
  http: number;
  body: Record<string, unknown>;
}

type Rpc = { data: unknown; error: { code?: string } | null };
/** Function names come from this file, never the request. Typed loosely: the generated types don't list them yet. */
const call = (db: ExtensionDb, fn: string, args: Record<string, unknown>) =>
  (db.rpc as unknown as (f: string, a: Record<string, unknown>) => Promise<Rpc>)(fn, args);

const rowOut = (m: { kind: string; id: string; company: string; position: string }) => ({ kind: m.kind, id: m.id, company: m.company, role: m.position });

/** A read failed before anything was written: nothing was saved. */
const fail = (what: string, code?: string): Outcome => {
  console.error(`extension ${what}:`, code ?? "no data");
  return { http: 500, body: { status: "error", error: "TALOS couldn't save this. Nothing was saved; try again." } };
};

/**
 * A write call failed or answered with nothing usable. The database may have committed before
 * the reply was lost, so the outcome is unknown, never "nothing was saved".
 */
const unknown = (what: string, code?: string): Outcome => {
  console.error(`extension ${what}:`, code ?? "no data");
  const done = what === "undo" ? "undone" : "saved";
  return { http: 502, body: { status: "unknown", error: `It isn't known whether this was ${done}. Reload TALOS to check before trying again.` } };
};

const changed: Outcome = { http: 409, body: { status: "changed", error: "That job changed in TALOS meanwhile. Nothing was saved; open the popup again." } };

const md5 = (s: string) => createHash("md5").update(s, "utf8").digest("hex");

/**
 * The capture rule's matches (findCaptureDuplicates over every live application and open to-apply
 * row, read as the token's user), with each match's description state read for just those rows.
 * Null when a read fails. description_version is md5 of the stored text, as the database's md5()
 * gives it, and has_description ignores outer spaces as its btrim() does.
 */
export async function findMatches(db: ExtensionDb, input: Pick<CaptureInput, "company" | "role" | "url">): Promise<Match[] | null> {
  const rows = await loadDuplicateCandidates(db);
  if (!rows) return null;
  const dups = findCaptureDuplicates({ employer: input.company, role: input.role, url: input.url }, rows);
  if (!dups.length) return [];
  const ids = (kind: "application" | "reminder") => dups.filter((d) => d.kind === kind).map((d) => d.id);
  const [apps, rems] = await Promise.all(
    (["application", "reminder"] as const).map((k) =>
      ids(k).length
        ? db.from(k === "application" ? "applications" : "application_reminders").select("id, job_description").in("id", ids(k))
        : Promise.resolve({ data: [] as { id: string; job_description: string | null }[], error: null }),
    ),
  );
  if (apps.error || rems.error || !apps.data || !rems.data) return null;
  const text = new Map([...apps.data, ...rems.data].map((r) => [r.id, r.job_description ?? ""]));
  return dups.map((d) => {
    const jd = text.get(d.id) ?? "";
    return {
      kind: d.kind === "application" ? "application" : "to_apply",
      id: d.id,
      company: d.company,
      position: d.position,
      same_link: d.sameLink,
      has_description: jd.replace(/^ +| +$/g, "") !== "",
      description_version: md5(jd),
    };
  });
}

export async function runCapture(db: ExtensionDb, input: CaptureInput): Promise<Outcome> {
  if (input.to_apply_id) return captureOnto(db, input, input.to_apply_id);
  const found = await findMatches(db, input);
  if (!found) return fail("find_matches");
  const decision = decide(input.action, found);
  const asked = input.update_existing_description;

  // An approved description update applies only to the row the owner was shown, still in the
  // state shown. Anything else (gone, a different row, a description added meanwhile) asks
  // again, and an approved update never falls through to creating a job.
  if (asked && (decision.kind !== "exists" || decision.match.id !== asked.id || decision.match.description_version !== asked.description_version)) {
    if (decision.kind === "exists") return { http: 200, body: existsBody(decision.match, input) };
    return changed;
  }

  // An answer to a reminder question (Replace, or Keep current reminder) applies only to the
  // to-apply item the question was about, still open. Otherwise nothing is written.
  const target = input.expected_to_apply_id;
  if (target && (decision.kind !== "apply_to_apply" || decision.match.id !== target)) return changed;

  if (decision.kind === "exists") {
    const m = decision.match;
    if (!asked) return { http: 200, body: existsBody(m, input) };
    if (!input.job_description) return { http: 400, body: { status: "invalid", error: "There's no description to save." } };
    const fn = m.kind === "application" ? "set_job_description" : "set_reminder_job_description";
    const idArg = m.kind === "application" ? { p_application_id: m.id } : { p_reminder_id: m.id };
    const out = await call(db, fn, { ...idArg, p_text: input.job_description, p_tool: EXTENSION_TOOL });
    const r = out.data as { status?: string; action_id?: string | null; detail?: string } | null;
    if (out.error || !r) return unknown("update_description", out.error?.code);
    if (r.status === "saved") return { http: 200, body: { status: "updated", action_id: r.action_id ?? null, row: rowOut(m) } };
    if (r.status === "invalid") return { http: 400, body: { status: "invalid", error: r.detail ?? "Not saved." } };
    return { http: 409, body: { status: "changed", error: "That entry changed meanwhile. Open the popup again." } };
  }

  if (decision.kind === "new_to_apply") {
    const out = await call(db, "extension_save_to_apply", saveToApplyArgs(input));
    return withDetails(db, saved(out, "save_to_apply", input), input);
  }

  const out = await call(db, "extension_mark_applied", {
    p_reminder_id: decision.kind === "apply_to_apply" ? decision.match.id : null,
    p_company: input.company, p_position: input.role, p_url: input.url, p_jd: input.job_description,
    p_remind_on: input.reminder_date,
    p_replace_reminder_id: input.confirm_replace_reminder?.id ?? null,
    p_replace_due: input.confirm_replace_reminder?.due_date ?? null,
    p_tool: EXTENSION_TOOL,
  });
  const res = saved(out, "mark_applied", input);
  // The question names the item it's about, so the answer can be bound to it.
  if (res.body.status === "confirm_reminder" && decision.kind === "apply_to_apply") res.body.to_apply_id = decision.match.id;
  // Only a new opportunity takes the page's location and type: a to-apply item keeps its own.
  return decision.kind === "new_application" ? withDetails(db, res, input) : res;
}

/** extension_save_to_apply's arguments: the capture as sent. */
export const saveToApplyArgs = (input: CaptureInput) => ({
  p_company: input.company, p_position: input.role, p_url: input.url, p_jd: input.job_description,
  p_remind_on: input.reminder_date, p_tool: EXTENSION_TOOL,
});

/**
 * After a new opportunity saved: its location and employment type, when the card had any,
 * through set_opportunity_details, linked to the capture in extension_capture_actions so its
 * Undo takes them back too. If the link can't be written, the details write is undone, so an
 * Undo never leaves them behind. The job is kept either way; `details` says which.
 */
async function withDetails(db: ExtensionDb, res: Outcome, input: CaptureInput): Promise<Outcome> {
  if (res.body.status !== "saved" || (!input.location && !input.employment_type)) return res;
  const row = res.body.row as { id: string };
  const capture = res.body.action_id as string | null;
  const out = await call(db, "set_opportunity_details", {
    p_record_id: row.id, p_location: input.location, p_employment_type: input.employment_type, p_tool: EXTENSION_TOOL,
  });
  const r = out.data as { status?: string; action_id?: string | null } | null;
  if (out.error || r?.status !== "saved") {
    console.error("extension details:", out.error?.code ?? r?.status ?? "no data");
    return { ...res, body: { ...res.body, details: "not_saved" } };
  }
  if (r.action_id && capture) {
    const link = await db.from("extension_capture_actions").insert({ action_id: r.action_id, capture_action_id: capture });
    if (link.error) {
      console.error("extension details link:", link.error.code ?? "no code");
      await call(db, "extension_undo", { p_action_id: r.action_id });
      return { ...res, body: { ...res.body, details: "not_saved" } };
    }
  }
  return { ...res, body: { ...res.body, details: "saved" } };
}

/**
 * "Already saved", with what the owner needs to approve an update. A picked reminder date
 * isn't applied to a job that's already saved (reminder_not_set says so); set it in TALOS.
 */
function existsBody(m: Match, input: CaptureInput) {
  return {
    status: "exists",
    row: rowOut(m),
    match: m.same_link ? "exact" : "possible",
    has_description: m.has_description,
    description_version: m.description_version,
    ...(input.reminder_date ? { reminder_not_set: true } : {}),
  };
}

const itemGone: Outcome = { http: 409, body: { status: "changed", error: "That to-apply item was applied, dismissed or removed in TALOS meanwhile. Nothing was saved; pick another." } };

/**
 * A save onto the to-apply item the owner picked. Add to to-apply fills in its link, description
 * and reminder (extension_attach_to_apply); Mark applied applies it (extension_mark_applied with
 * the item), reminder question and all.
 */
async function captureOnto(db: ExtensionDb, input: CaptureInput, id: string): Promise<Outcome> {
  if (input.action === "to_apply") {
    const out = await call(db, "extension_attach_to_apply", {
      p_id: id, p_url: input.url, p_jd: input.job_description, p_remind_on: input.reminder_date, p_tool: EXTENSION_TOOL,
    });
    return saved(out, "attach_to_apply", input);
  }
  const out = await call(db, "extension_mark_applied", {
    p_reminder_id: id,
    p_company: input.company, p_position: input.role, p_url: input.url, p_jd: input.job_description,
    p_remind_on: input.reminder_date,
    p_replace_reminder_id: input.confirm_replace_reminder?.id ?? null,
    p_replace_due: input.confirm_replace_reminder?.due_date ?? null,
    p_tool: EXTENSION_TOOL,
  });
  const res = saved(out, "mark_applied", input);
  if (res.body.status === "confirm_reminder") res.body.to_apply_id = id;
  return res;
}

function saved(out: Rpc, what: string, input: CaptureInput): Outcome {
  const r = out.data as Record<string, unknown> | null;
  if (out.error || !r) return unknown(what, out.error?.code);
  switch (r.status) {
    case "saved":
    case "unchanged": {
      const row = r.row as { kind: string; id: string; company: string; position: string };
      return {
        http: 200,
        body: {
          status: r.status,
          action_id: r.action_id,
          row: rowOut(row),
          ...(typeof r.description_kept === "boolean" ? { description_kept: r.description_kept } : {}),
          ...(typeof r.reminder === "string" ? { reminder: r.reminder } : { reminder: r.reminder_set ? "set" : "none" }),
          ...(typeof r.from_to_apply === "boolean" ? { from_to_apply: r.from_to_apply } : {}),
        },
      };
    }
    case "confirm_reminder":
      return { http: 200, body: { status: "confirm_reminder", existing: r.existing } };
    case "invalid":
      return { http: 400, body: { status: "invalid", error: typeof r.detail === "string" ? r.detail : "Not saved." } };
    case "conflict":
    case "not_found":
      if (input.to_apply_id) return itemGone;
      return { http: 409, body: { status: "changed", error: "That job changed in TALOS meanwhile. Open the popup again." } };
    default:
      return unknown(what, String(r.status));
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Undo of one capture: extension_undo, which reverts each of its writes with undo_action (chat's Undo). */
export async function runUndo(db: ExtensionDb, body: unknown): Promise<Outcome> {
  const id = body && typeof body === "object" ? (body as Record<string, unknown>).action_id : null;
  if (typeof id !== "string" || !UUID.test(id)) return { http: 400, body: { status: "invalid", error: "action_id must be an id from a save." } };
  const out = await call(db, "extension_undo", { p_action_id: id });
  const r = out.data as { status?: string } | null;
  if (out.error || !r) return unknown("undo", out.error?.code);
  switch (r.status) {
    case "done":
      return { http: 200, body: { status: "undone" } };
    case "already_undone":
      return { http: 200, body: { status: "already_undone" } };
    case "not_found":
      return { http: 404, body: { status: "not_found", error: "No save has that id." } };
    case "not_extension":
      return { http: 403, body: { status: "refused", error: "Only saves made from the extension can be undone here." } };
    case "conflict":
      return { http: 409, body: { status: "conflict", error: "It changed in TALOS since, so nothing was undone. Undo it in TALOS." } };
    default:
      return unknown("undo", String(r.status));
  }
}
