// Settings > About: what Talos is and everything in it, as one plain-text block the owner
// can read, edit or copy. Pure; the page (app/settings/about) supplies the live parts: which
// tabs are archived, which Watch tabs exist, and the owner's edits (public.about_edits).
//
// Keeping it current: every tab has one entry in ABOUT_TABS, and every Watch kind one
// line in WATCH_KINDS. tests/unit/about.test.ts fails when a tab in lib/tabs.ts or
// lib/tabGroups.ts has no entry here, and TypeScript fails when a WatchKind has no line,
// so adding a tab means writing its description here too.
//
// Editing: the text here is the built-in default. The owner can replace any piece of it in
// the app ("general", a tab's key, "watch:<kind>", or a Technical section's "tech:<section>",
// whose text is in lib/aboutTechnical.ts); an edit wins over the default until
// it's reset. Only the descriptions are editable: labels, where a tab lives and the
// archived/paused marks always come from the app.

import { ABOUT_TECHNICAL } from "./aboutTechnical";
import type { WatchKind } from "./watch/types";

export const ABOUT_GENERAL = [
  "Talos is a personal tracking app. It began as one person's, its owner's, and is now in a small invite-only beta: people the owner invites get their own account, and each person sees and changes only their own data. The owner runs the database, so they can technically see everything in it, and the privacy page says they won't look unless asked. It's a mobile-first web app (Next.js, installable to the home screen) backed by Supabase. The bottom bar has Chat, Watch, TALOS (every tab), Finances (the owner's only) and Settings.",
  "The main way in is Chat: type a short message like \"168.4\", \"chipotle bowl\", \"ran 3 mi in 27:30\" or \"applied to Stripe\", and a Claude model picks the tab and fills in the fields. Simple messages are settled by rules without calling the model at all. Code then checks every field against what was actually typed, so nothing is made up; unmeasured foods that aren't saved can be proposed as an estimate range, saved only after you confirm. Anything unclear comes back as a card to confirm, pick from, or fill in, and every save has an Undo. Typing \"EOD\" starts the end-of-day questions.",
  "Talos can also be reached from outside the app: a Claude connector (MCP), which anyone with an account can connect to their own data, logs weigh-ins, food (typed, saved or estimated from a photo), spending, applications, callbacks, LeetCode and reminders, and reads totals, week overviews and an interview-day sheet; a Chrome extension (on a laptop) sends a job posting to Applications or the To apply list, or onto a to-apply item already there; and for the owner, Inbox updates read application emails from Gmail and propose status changes, and chat adds Google Calendar events after a confirm.",
  "Each tab can also be used by hand: add, edit and delete rows, with stats and charts built from your own entries. The TALOS page shows a card per tab, with the rows on each card picked in Settings > Home cards. Watch pulls in outside information (scores, headlines, jobs, weather, trains, newsletters, and for the owner a Google calendar) on a schedule, read-only; a new account's Watch starts empty. Finances covers the bank account through Plaid, plus spending and subscriptions; it's the owner's alone.",
  "Getting in: with beta onboarding on, an invite link opens an install page, then 8-digit email code or Google sign-up (invited emails only). Setup asks what brings you here, then tabs, targets, notifications (phone), device setup (laptop extras on phone; MCP, extension and phone QR on computer), and ends with your first Chat entry; after logging, TALOS offers a season (note and up to 7 goals). Settings > Setup checklist (and desktop suggestions) shows the rest.",
  "Around the tabs: tabs can be archived to hide them without losing data; your own lists (spending categories, application statuses, Recommendations categories) can be added to right from a picker, renamed, reordered and removed; a section that can't load says so with a Retry instead of vanishing; a weekly email digest goes out to your account email; push notifications (overdue reminders, a to-apply digest, finished chess games, a nudge on days nothing's logged) reach the installed app; Settings > Export copies several tabs as one, and Settings also exports a markdown review packet and JSON backup (with no restore). Chess (a chess.com username) is set in Settings > Features; Google, Plaid, the portfolio and custom tools are the owner's only. Each person's use of Claude has a daily and a monthly limit (the owner's has none), shown in Settings > API usage. Settings also sends feedback to the owner and links to Your account (shows which account you're on, signs out, and can delete the account with everything in it). Throughout, Talos only shows numbers and your own words. It never judges or rewrites them. Model-written text appears only in the tabs built around it (Learning, Behavioral Mocks), and an estimate (a food photo, a restaurant meal) is always shown as a range and saved only after a yes.",
].join("\n\n");

export interface AboutTab {
  /** A key from lib/tabs.ts (archivable, chat or once-in-a-while) or a fixed tab's own name. */
  key: string;
  label: string;
  /** Where it lives in the app. */
  where: string;
  about: string;
  /** Hidden behind a feature flag that's off: listed, but marked as off. */
  off?: boolean;
}

/** Every tab, in the order the app shows them. */
export const ABOUT_TABS: AboutTab[] = [
  { key: "chat", label: "Chat", where: "Bottom bar", about: "Logs to any tab from one short message. A chip narrows a message to one tab; a mic dictates. Standalone queries like \"today\", \"totals\" or \"week\" return a factual status card directly from your data without calling a model. \"EOD\" asks the end-of-day questions set in Settings. Chat history and API usage are in Settings. Over the day's or month's Claude limit, Chat says so and when it resets." },
  { key: "weight", label: "Weight", where: "TALOS", about: "Daily weigh-ins with notes, weekly averages, a chart, phases, and breaks (trips, weeks away) marked on it. Exports as a spreadsheet, optionally with every Lifts set. Always on." },
  { key: "workout", label: "Lifts", where: "TALOS > Weight", about: "Workouts from Liftoff: export a CSV in Liftoff and paste it into Chat; code checks every line, then saves the sets (pasting the same workout again replaces it). Search or pick an exercise (grouped Push, Pull, Legs) to see its estimated 1RM over time (weight × (1 + reps ÷ 30), each session's best set; most reps for bodyweight work), then each week's workouts day by day, as exported. Open it from the Weight | Lifts switch." },
  { key: "nutrition", label: "Nutrition", where: "TALOS", about: "Calories and protein per day against targets set in Settings. Log one-off foods, saved meals (with ingredients, and an optional price or a linked saved spending that also logs spending), or foods from the library. In Chat and the Claude connector, a food without numbers that isn't saved can be proposed as an estimate range, saved at the midpoint only after you confirm." },
  { key: "runs", label: "Runs", where: "TALOS", about: "Distance, time and pace for each run, with weekly mileage." },
  { key: "applications", label: "Applications", where: "TALOS > Recruiting", about: "Job applications sent and their status (the statuses are your own list: add, rename, reorder, remove), plus a To apply list of postings with reminders. + adds a role (company, position, link, the pasted job description) and Save and tailor goes straight to Tailor resume, where Mark applied ends the path. Each job's page edits everything about it and keeps its job description, a Copy as prompt for tailoring a resume (its wording editable right there with Edit prompt), the resume files used, and attachments: files (up to 10 MB), notes and links. Postings can come in from the Chrome extension, and Inbox updates propose status changes from Gmail." },
  { key: "callbacks", label: "Callbacks", where: "TALOS > Recruiting", about: "Recruiter calls, online assessments and interviews, with scores, outcomes, your debriefs and a thread of updates." },
  { key: "leetcode", label: "LeetCode", where: "TALOS > Recruiting > Interviews", about: "Problems worked on, with result, hints used, minutes, notes, difficulty and topic, weekly counts, and a redo queue for ones to try again." },
  { key: "sysdesign", label: "System Design Mocks", where: "TALOS > Recruiting > Interviews", about: "Summaries of mock system design rounds, pasted in after each one." },
  { key: "aiassisted", label: "AI-Assisted Mocks", where: "TALOS > Recruiting > Interviews", about: "Summaries of mock AI-assisted coding rounds (coding with an AI assistant allowed)." },
  { key: "behavioral", label: "Behavioral Mocks", where: "TALOS > Recruiting > Interviews", about: "Full mock behavioral rounds. Give the role, and optionally the company and the job description (PDF or pasted); an Architect model writes one tailored question for each of six areas (conflict, failure, ambiguity, leadership, ownership, teamwork), plus \"Why this company?\" if you want it, each with a rubric and a target length. Answer each out loud with the mic while a clock counts up; a Grader model grades the content, and the app takes off a Yap Penalty (1 point per full 15 seconds over the target, at most 3). The summary has the overall score; copy the full scorecard as Markdown, or any question's second-opinion prompt for another model. Which model plays each role is set in Settings. The owner's only for now." },
  { key: "resume", label: "Resume", where: "TALOS > Recruiting", about: "The base resume for each template (SWE, AI/ML and any added), edited with the same builder as Tailor resume and saved as the base every new one starts from; the bullet bank, where a bullet that probably wraps in the template's font is flagged (an estimate; saying how many lines it really took in Overleaf calibrates that template), as it is in the builder; the templates' LaTeX; and the Copy as prompt wording, base text and resume files. Always on, kept out of chat and the review packet, and no model is called." },
  { key: "personal", label: "Personal Journal", where: "TALOS > Journals", about: "Personal journal entries in your own words." },
  { key: "journal", label: "Work Journal", where: "TALOS > Journals", about: "Notes on work: what was done, learned, and decided." },
  { key: "content", label: "Content", where: "TALOS > Journals", about: "Ideas for content to make. Custom journals you create (+ New journal on the Journals page) live beside Personal, Work and Content and work right away in Chat and the Claude connector." },
  { key: "experiences", label: "Recommendations & Experiences", where: "TALOS", about: "Things people recommend (books, podcasts, movies & TV, music, restaurants, travel, hobbies, wellness routines, career strategies, financial moves), grouped by category (your own list) as a checklist with who recommended each. Checking one off moves it to Experiences, the archive, with an optional note and 1–5 rating. Chat adds them (\"add Atomic Habits to books, recommended by Sarah\") and checks them off (\"I finished Atomic Habits\")." },
  { key: "chess", label: "Chess", where: "TALOS", about: "Your chess.com games and ratings, once your chess.com username is set in Settings > Features (rapid, blitz, bullet), read live: a day's record and games, each rating's change, and a summary of that day's week. Starts archived for new accounts (unarchive in Settings > Tabs). Games aren't stored; a note on a game is, written here or by Claude through the connector after a game the owner talked through. Export gives every game since Dec 2, 2026, when the owner started reviewing games here, with the notes (optionally with each game's moves)." },
  { key: "learning", label: "Learning", where: "TALOS > Once in a while", about: "AI-built curriculums. Give a topic, where you're starting from, which days you'll study and optionally a finish-by date (\"6 weeks\" or \"Dec 20\"); an Architect model (Claude Sonnet 5.5) writes the modules, each with a diagram and 3 or 4 bullets. Each lesson is a Socratic chat with a Tutor model (Claude Haiku 5.5) that marks the module complete once you've shown you get it (or use Mark done). Recalibrate rewrites the rest more gently when you're stuck. Missed days shift the schedule (with a finish-by date it shows whether you're on track); today's lesson shows at the top of Watch. The owner's only for now." },
  { key: "longterm", label: "Long Term", where: "TALOS (under Once in a while for the owner)", about: "Always on. Seasons (a semester, a summer, a break), each with its plan written at the start and dated updates and reviews along the way." },
  { key: "reminders", label: "Long-Term Reminders", where: "TALOS (under Once in a while for the owner)", about: "Things to remember months out. Each waits here until its \"show from\" day, then joins the reminders banner. Everyday reminders sit at the top of the TALOS page." },
  { key: "letters", label: "Future Letters", where: "TALOS (under Once in a while for the owner)", about: "Letters to your future self, with pictures. Seal one for a date and it unlocks at the same time of day it was sealed and is emailed to your account email; until then only its dates show, and the text never leaves the database. Old FutureMe letters can be pasted in with the text hidden." },
  { key: "portfolio", label: "Portfolio", where: "TALOS > Once in a while", about: "Edits the public portfolio site's projects, timeline and experience cards; saves go live after the site rebuilds. The owner's only." },
  { key: "watch", label: "Watch", where: "Bottom bar", about: "Outside information, read-only, refreshed on a schedule. A new account starts with none; + adds one (job postings only while Applications is in use, Google Calendar for the owner only, Boston MBTA last). Each source can be hidden (kept under Hidden, turned back on in its settings) or deleted for good with everything it saved, from its settings or with × in the list (Sources, top right, or Hidden); deleting asks first and offers Hide instead. Its tabs are listed below." },
  { key: "finances", label: "Finances: Accounts", where: "Bottom bar", about: "Checking balance and transactions, synced from Plaid or entered by hand; a transaction can be added to Spending in one tap. Kept out of chat and the review packet. The owner's only." },
  { key: "spending", label: "Spending", where: "Finances", about: "What you spend, by category (your own list), this month and over a rolling window (30 days unless changed), counted from a start date you set. Part of Finances, so the owner's only. Logged by hand, from chat or the Claude connector, from a bank transaction, or from a saved spending; a saved spending can be linked to a saved meal so logging either logs both, with one Undo." },
  { key: "subscriptions", label: "Subscriptions", where: "Finances", about: "Recurring subscriptions with their price and cadence; added or cancelled by hand or from chat." },
  { key: "eod", label: "End of day", where: "Settings", about: "The questions \"EOD\" asks in chat, the hour its button appears (it stays until 4 AM), and where each answer goes: a tab (saved through that tab's chat tools when you tap Save EOD) or kept under its question." },
  { key: "inbox", label: "Inbox updates", where: "Settings", about: "The owner's only. Scans Gmail (read only) for application emails, once Google is switched on in Settings > Features. Claude labels each one (rejection, OA, interview…), code checks the company is really in the email, and a banner proposes the change to Applications for a yes." },
  { key: "extension", label: "Chrome extension", where: "Settings", about: "\"Send this job to TALOS\", for Chrome on a laptop or desktop: captures a job posting as an application or a to-apply item, or saves it onto a to-apply item already in TALOS, catching duplicates, with Undo. Connect extension in Settings > Extension signs it in with one click (a revocable token, never shown); a token can still be made and pasted instead. On a phone, that page says to connect from a computer." },
  { key: "connector", label: "Claude connector", where: "Outside the app", about: "An MCP server Claude can use to log weight, food (typed, saved or estimated from a photo), spending (and fix a logged one), saved meals and foods, applications, callbacks, LeetCode, reminders, journals (write-only for work/personal, read and write for custom journals) and (the owner's only) Talos Improvements; read today's totals, week and period overviews, the redo queue and an interview-day sheet; find a recent chess.com game and write a review note on it from what the owner said while playing; and undo its last write. Anyone with an account can connect Claude to their own TALOS: add a custom connector with the address ending in /api/mcp, sign in, and approve." },
  { key: "export", label: "Export", where: "Settings", about: "Copies several tabs' exports at once as one markdown text, each tab's section as its own Copy as markdown gives it." },
  { key: "home-cards", label: "Home cards", where: "Settings", about: "Picks which rows each card on the TALOS page shows; an untouched card shows its defaults." },
  { key: "talos", label: "Talos Improvements", where: "Settings", about: "A checklist of ideas for improving Talos itself. The owner's only: everyone else sends ideas from Settings > Help > Send feedback." },
  { key: "weekly-email", label: "Weekly email", where: "Settings", about: "A digest emailed each week to your account email, on the day and hour picked: open reminders and a summary of the last 7 days, with each section switchable." },
  { key: "notifications", label: "Notifications", where: "Settings", about: "Push notifications to the installed app, turned on per device (on iPhone, from TALOS opened from the Home Screen): overdue reminders, repeated every few hours while they stay overdue; a daily digest of jobs not yet applied to; each finished chess.com game, which opens its note; and a nudge at a chosen hour on days nothing has been logged yet. Each kind can be switched off, with quiet hours when nothing is sent." },
  { key: "account", label: "Help and Account", where: "Settings", about: "Your account (at the top of Settings) shows the email, sign-in method and role of the account you're on, signs out this device only and forgets what this browser kept for you. Delete account (not offered to the owner) asks you to type DELETE, then disconnects Google, removes your files and every row of yours for real, and removes your sign-in; it's the one thing in Talos that doesn't soft-delete. Send feedback writes a message to the owner (with the page you came from unless you turn that off; the owner gets a push), and \"Something broken? Text me\" opens a text to the owner when a support number is set." },
  { key: "owner-tools", label: "Users, Errors, Invites and Feedback", where: "Settings", about: "The owner's only. Users lists every account with when it joined and was last active, its rough Claude cost and its caps (editable), and can revoke its connector and extension tokens, disable it (it's paused and can't sign in) or re-enable it. It can also switch a person's AI off (or start them that way from their invite): nothing they write goes to an AI model, Chat becomes Quick log (a weigh-in, a saved meal's name or a \"journal:\" note; anything else points to the + button), and the connector, label scan and Inbox updates go away. Errors groups the server errors, cron failures and screen crashes of the last 30 days by kind and by who they hit; a new kind pushes an alert to the owner. Invites (with the beta onboarding on) adds and removes the emails allowed to sign up, each with a code for signing up from another address. Feedback is everyone's messages, marked read there." },
];

/** What each kind of Watch tab shows. A Record, so a new WatchKind can't be left out. */
export const WATCH_KINDS: Record<WatchKind, { label: string; about: string }> = {
  espn_team: { label: "Team", about: "a team picked from ESPN's team list: its recent and upcoming games, live scores and players' season averages, from ESPN" },
  espn_news: { label: "Sports headlines", about: "a league's latest headlines, from ESPN" },
  headlines: { label: "Tech headlines", about: "top stories from Hacker News and chosen RSS feeds" },
  jobs: { label: "Job postings", about: "new postings matching chosen roles and locations, with companies already applied to marked" },
  weather: { label: "Weather", about: "the forecast for a default place, plus other saved places; Locations lists them all, to add, reorder, delete or pick the default" },
  transit: { label: "Boston MBTA", about: "live MBTA departures (Boston only) for the commute, switching direction at a set time of day, with alerts" },
  newsletter: { label: "Newsletter", about: "the latest issue of Morning Brew or Tech Brew, read from its public page, with Morning Brew's markets card" },
  calendar: { label: "Google Calendar", about: "upcoming events from chosen Google calendars, which the card can also add, change and delete; only the owner can add this source" },
};

// ---- The owner's edits ---------------------------------------------------------------------

/** Owner edits: key → text that replaces the built-in one. Keys: "general", a tab key, "watch:<kind>", "tech:<section>". */
export type AboutEdits = Record<string, string>;

/** Longest text one edit may be. */
export const ABOUT_MAX = 4000;
/** A Technical section runs longer. */
export const TECH_MAX = 6000;
export const maxFor = (key: string) => (key.startsWith("tech:") ? TECH_MAX : ABOUT_MAX);

/**
 * The most all saved edits together may take, as JSON bytes. The table refuses more than
 * 256 KB; jsonb stores an edit in no more bytes than its JSON text (escapes shrink, a key's
 * header grows by a few bytes), so this leaves room. Checked on the whole save rather than
 * reserving every key's cap, so a new section doesn't need the check raised.
 */
export const EDITS_MAX_BYTES = 250_000;
export const editsBytes = (edits: AboutEdits) => new TextEncoder().encode(JSON.stringify(edits)).length;

export const GENERAL_KEY = "general";
export const watchKey = (kind: WatchKind) => `watch:${kind}`;

/** Every editable key with its built-in text. */
export function aboutDefaults(): Map<string, string> {
  return new Map<string, string>([
    [GENERAL_KEY, ABOUT_GENERAL],
    ...ABOUT_TABS.map((t) => [t.key, t.about] as [string, string]),
    ...(Object.keys(WATCH_KINDS) as WatchKind[]).map((k) => [watchKey(k), WATCH_KINDS[k].about] as [string, string]),
    ...ABOUT_TECHNICAL.map((t) => [t.key, t.text] as [string, string]),
  ]);
}

/** Line endings as "\n", trailing spaces off each line, and blank lines around the text gone. */
function tidy(text: string) {
  return text.replace(/\r\n?/g, "\n").replace(/[ \t]+$/gm, "").replace(/^\n+|\n+$/g, "");
}

/**
 * What gets saved: known keys only, text tidied, and only where it differs from the built-in
 * text (so an edit put back to the default, or emptied, is simply no edit). Unknown keys and
 * non-strings are dropped, which also cleans up what a removed tab left behind. Text over
 * its cap (maxFor) is rejected by the editor before this; here it's cut as a backstop.
 */
export function cleanEdits(edits: Record<string, unknown>): AboutEdits {
  const defaults = aboutDefaults();
  const out: AboutEdits = {};
  for (const [key, def] of defaults) {
    const v = edits[key];
    if (typeof v !== "string") continue;
    const text = tidy(v).slice(0, maxFor(key));
    if (text && text !== def) out[key] = text;
  }
  return out;
}

/** The edits as stored, read defensively: anything that isn't a key → string object is no edits. */
export function parseEdits(raw: unknown): AboutEdits {
  return raw && typeof raw === "object" && !Array.isArray(raw) ? cleanEdits(raw as Record<string, unknown>) : {};
}

// ---- Building the page ---------------------------------------------------------------------

export interface AboutWatchTab {
  title: string;
  kind: WatchKind;
  enabled: boolean;
}

export interface AboutItem {
  /** The edit key; one key can show on several items (two Watch tabs of the same kind). */
  key: string;
  /** "Runs (TALOS, archived)"; empty for General. */
  head: string;
  text: string;
  /** The text is the owner's, not the built-in one. */
  edited: boolean;
}

export interface AboutSection {
  title: string;
  items: AboutItem[];
  /** Shown instead of items when there's nothing to list. */
  note?: string;
}

/** The About page, in sections. `archived` holds archived tab keys; `watch` is null if it failed to load. */
export function aboutSections(archived: ReadonlySet<string>, watch: AboutWatchTab[] | null, edits: AboutEdits = {}): AboutSection[] {
  const pick = (key: string, def: string) => ({ text: edits[key] ?? def, edited: edits[key] != null });
  const tabs = ABOUT_TABS.map((t): AboutItem => {
    const marks = [t.where, ...(archived.has(t.key) ? ["archived"] : []), ...(t.off ? ["turned off for now"] : [])];
    return { key: t.key, head: `${t.label} (${marks.join(", ")})`, ...pick(t.key, t.about) };
  });
  const watchItems = (watch ?? []).map((w): AboutItem => {
    const k = WATCH_KINDS[w.kind];
    // A kind this build doesn't know (added in the database first) can't be edited: no default to fall back to.
    const text = k ? pick(watchKey(w.kind), k.about) : { text: "a Watch source", edited: false };
    return { key: k ? watchKey(w.kind) : "", head: `${w.title} (${k?.label ?? w.kind}${w.enabled ? "" : ", paused"})`, ...text };
  });
  return [
    { title: "General", items: [{ key: GENERAL_KEY, head: "", ...pick(GENERAL_KEY, ABOUT_GENERAL) }] },
    { title: "Tabs currently supported", items: tabs },
    {
      title: "Watch tabs",
      items: watchItems,
      ...(watch == null ? { note: "Couldn't load Watch tabs." } : watch.length === 0 ? { note: "None set up yet." } : {}),
    },
  ];
}

/** The same sections as plain text, for the clipboard. */
export function aboutText(sections: AboutSection[]) {
  return sections
    .map((s) => {
      const body =
        s.title === "General"
          ? s.items.map((i) => i.text).join("\n\n")
          : s.items.length
            ? s.items.map((i) => `- ${i.head}: ${i.text}`).join("\n")
            : `- ${s.note ?? "None."}`;
      return `${s.title}:\n${body}`;
    })
    .join("\n\n");
}

// ---- The Technical view ----------------------------------------------------------------------

export interface TechItem {
  key: string;
  title: string;
  text: string;
  edited: boolean;
}

/** The Technical view's sections, each with the owner's edit if there is one. */
export function technicalSections(edits: AboutEdits = {}): TechItem[] {
  return ABOUT_TECHNICAL.map((t) => ({ key: t.key, title: t.title, text: edits[t.key] ?? t.text, edited: edits[t.key] != null }));
}

/** The Technical view as markdown, for the clipboard (and pasting into an AI conversation). */
export function technicalText(sections: TechItem[]) {
  return ["# TALOS: how it works", ...sections.map((s) => `## ${s.title}\n\n${s.text}`)].join("\n\n");
}

/** Both General and Technical context combined, for copying the full app context at once. */
export function aboutAllText(sections: AboutSection[], tech: TechItem[]) {
  return `${aboutText(sections)}\n\n---\n\n${technicalText(tech)}`;
}
