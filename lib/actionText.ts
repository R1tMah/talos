// How an actions-log entry reads ("logged weight 168.2 lb, Oct 10"). Built by code from the
// stored rows, never by a model. Shared by the app's Undo toasts (lib/undo.ts) and the MCP
// connector's undo_last, so both describe an undone write the same way.

import { fmtDay } from "./date";

type Row = Record<string, unknown>;

export interface ActionRow {
  id: string;
  tool: string;
  table_name: string;
  before: Row | null;
  after: Row | null;
}

const str = (v: unknown) => (v == null ? "" : String(v));

/** "weight 168.2 lb, Oct 10", "chipotle bowl (650 cal)", ... */
export function describeRow(table: string, r: Row | null): string {
  if (!r) return table;
  switch (table) {
    case "weights":
      return `weight ${Number(r.weight_lb).toFixed(1)} lb, ${fmtDay(str(r.logical_date))}`;
    case "food_log":
      return `${str(r.description)} (${str(r.calories)} cal)`;
    case "saved_meals":
      return `saved meal ${str(r.name)}`;
    case "leetcode_log":
      return str(r.title);
    case "callbacks":
      return `${str(r.company)} ${str(r.kind)}`;
    case "callback_updates":
      return r.parent_id ? "callback reply" : "callback update";
    case "notes":
      return { journal: "work journal entry", personal: "personal journal entry", talos: "Talos improvement", sysdesign: "system design mock summary", aiassisted: "AI-assisted mock summary", weight: "weight note", custom: "custom journal entry", uncategorized: "uncategorized journal entry" }[str(r.kind)] ?? "content idea";
    case "journals":
      return `journal "${str(r.name)}"`;
    case "season_journals":
      return "season's journal choice";
    case "breaks":
      return `break "${str(r.label)}"`;
    case "applications":
      return `${str(r.company)} application`;
    case "foods":
      return `food ${str(r.name)}`;
    case "reminders":
      return `reminder "${str(r.body)}"`;
    case "recurring_reminders":
      return `recurring reminder "${str(r.body)}"`;
    case "application_reminders":
      return `reminder to apply to ${str(r.company)}`;
    case "sets":
      return `set ${r.weight_lb == null ? "bodyweight" : `${Number(r.weight_lb)} lb`} × ${str(r.reps)}`;
    case "workouts":
      return `workout, ${fmtDay(str(r.logical_date))}`;
    case "exercises":
      return `exercise ${str(r.name)}`;
    case "finance_transactions":
      return `transaction ${str(r.description)}`;
    case "checking_balances":
      return "checking balance";
    case "vanguard_holdings":
      return `fund ${str(r.fund)}`;
    case "spending":
      return `spending $${Number(r.amount).toFixed(2)}, ${str(r.what)}`;
    case "spend_categories":
      return `spending category ${str(r.name)}`;
    case "application_statuses":
      return `application status ${str(r.name)}`;
    case "application_status_stages":
      return "status's stage";
    case "experience_categories":
      return `Recommendations category ${str(r.name)}`;
    case "life_experiences":
      return `${r.status === "completed" ? "experience" : "recommendation"} "${str(r.title)}"`;
    case "chess_notes":
      return "chess game note";
    case "seasons":
      return `season "${str(r.name)}"`;
    case "season_notes":
      return r.label === "Review" ? "season review" : "season update";
    case "application_resumes":
      return `resume ${str(r.pdf_name) || "snapshot"}`;
    case "resume_templates":
      return `${str(r.name)} base resume`;
    // Bank rows are described by kind only: no bullet text in a toast.
    case "resume_entries":
      return r.kind === "education" ? "bank education entry" : `bank ${str(r.kind)} entry`;
    case "resume_bullets":
      return "bank bullet";
    case "resume_skill_lines":
      return "bank skill line";
    // Attachments by kind only: no label, note or link in a toast.
    case "job_attachments":
      return `job ${str(r.kind) || "attachment"}`; // "job file", "job note", "job link"
    case "opportunity_details":
      return "job location and type";
    // Library documents by kind only: no document name, label or file name in a toast.
    case "documents":
      return "library document";
    case "document_versions":
      return `document ${r.format === "link" ? "link" : "version"}`;
    case "opportunity_documents":
      return "job's document";
    // Neutral words only: no meeting, contact or note text in a toast.
    case "interview_events":
      return "event details";
    case "interview_event_changes":
      return `event ${{ scheduled: "scheduling", rescheduled: "reschedule", canceled: "cancellation", completed: "marked as held" }[str(r.change)] ?? "change"}`;
    case "prep_activity_types":
      return `preparation activity "${str(r.name)}"`;
    case "prep_entries":
      return `preparation entry, ${fmtDay(str(r.logical_date))}`;
    // Contacts by kind only: no name, note or summary in a toast.
    case "contacts":
      return "contact";
    case "contact_opportunities":
      return "contact's job link";
    case "contact_interactions":
      return "contact conversation";
    default:
      return table;
  }
}

/** "logged", "edited" or "deleted", from the action's before/after. */
export function verbOf(a: Pick<ActionRow, "before" | "after">) {
  if (!a.before) return "logged";
  if (a.after && a.after.deleted_at && !a.before.deleted_at) return "deleted";
  return "edited";
}

export const describeAction = (a: ActionRow) => `${verbOf(a)} ${describeRow(a.table_name, a.after ?? a.before)}`;

/**
 * Why undo_action left a food alone (detail food_in_meal): "That food is an ingredient in Usual bowl
 * and Wrap", from the saved meals it named. Chat's toast and the connector's undo_last both say it.
 */
export function mealsUsing(meals: unknown): string {
  const names = Array.isArray(meals) ? meals.filter((m): m is string => typeof m === "string" && !!m) : [];
  return names.length ? `That food is an ingredient in ${joinNames(names)}` : "That food is an ingredient in a saved meal";
}

function joinNames(names: string[]): string {
  return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}
