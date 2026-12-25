import { isDay } from "./isDay.mjs";
import { NO_POSITION } from "./NO_POSITION.mjs";
import { roundKey } from "./roundKey.mjs";

const KINDS = ["OA", "Interview", "Recruiter"];
const STATUSES = ["Applied", "OA Stage", "Interview", "Offer", "Rejected"];

/**
 * Reads a cycle file ({ cycle, applications?, callbacks }) into the applications and rounds to
 * import, in file order. Strings are kept exactly as written, since the text is the owner's own;
 * only a blank position becomes NO_POSITION. Fields with no column (pay, where it was found, the
 * sheet's colors and notes) are read past. Throws one error listing every problem, so nothing is
 * half-imported from a file with a typo in row 200.
 */
export function parseCallbackFile(json) {
  const problems = [];
  if (!Array.isArray(json?.callbacks)) throw new Error("The file needs a callbacks list.");
  const appList = json.applications ?? [];
  if (!Array.isArray(appList)) throw new Error("applications must be a list.");

  const keys = new Set();
  const applications = appList.map((a, i) => {
    const at = `application ${i + 1}`;
    if (typeof a?.key !== "string" || !a.key) problems.push(`${at}: no key`);
    else if (keys.has(a.key)) problems.push(`${at}: key ${a.key} is used twice`);
    keys.add(a?.key);
    if (typeof a?.company !== "string" || !a.company.trim()) problems.push(`${at}: no company`);
    if (a?.position != null && typeof a.position !== "string") problems.push(`${at}: position isn't text`);
    if (!isDay(a?.applied_date)) problems.push(`${at}: applied_date must be a real YYYY-MM-DD`);
    if (!STATUSES.includes(a?.status)) problems.push(`${at}: status must be one of ${STATUSES.join(", ")}`);
    if (a?.resume_name != null && typeof a.resume_name !== "string") problems.push(`${at}: resume_name isn't text`);
    return {
      key: a?.key,
      company: a?.company,
      position: typeof a?.position === "string" && a.position.trim() ? a.position : NO_POSITION,
      applied_date: a?.applied_date,
      status: a?.status,
      resume_name: a?.resume_name ? a.resume_name : null,
    };
  });

  const rounds = json.callbacks.map((c, i) => {
    const at = `callback ${i + 1}`;
    const optional = (key) => {
      const v = c?.[key];
      if (v == null) return null;
      if (typeof v !== "string") problems.push(`${at}: ${key} isn't text`);
      return v === "" ? null : v;
    };
    if (typeof c?.company !== "string" || !c.company.trim()) problems.push(`${at}: no company`);
    if (!KINDS.includes(c?.kind)) problems.push(`${at}: kind must be one of ${KINDS.join(", ")}`);
    if (!isDay(c?.date)) problems.push(`${at}: date must be a real YYYY-MM-DD`);
    if (c?.debrief != null && typeof c.debrief !== "string") problems.push(`${at}: debrief isn't text`);
    if (c?.application != null && !keys.has(c.application)) problems.push(`${at}: no application with key ${c.application}`);
    const notes = c?.notes ?? [];
    if (!Array.isArray(notes)) problems.push(`${at}: notes must be a list`);
    else notes.forEach((n, j) => {
      if (typeof n !== "string" || !n.trim()) problems.push(`${at}: note ${j + 1} is empty`);
    });
    return {
      company: c?.company,
      kind: c?.kind,
      date: c?.date,
      score: optional("score"),
      outcome: optional("outcome"),
      debrief: c?.debrief ?? "",
      notes: Array.isArray(notes) ? notes : [],
      application: c?.application ?? null,
    };
  });
  const seen = new Set();
  rounds.forEach((r, i) => {
    const k = roundKey(r);
    if (seen.has(k)) problems.push(`callback ${i + 1}: repeats an earlier one (same company, kind and date)`);
    seen.add(k);
  });
  if (problems.length) throw new Error(`${problems.length} problem(s) in the file:\n- ${problems.join("\n- ")}`);
  return { applications, rounds };
}
