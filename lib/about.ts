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
  "I built TALOS to make it easier to audit my life while staying intentional about what I pay attention to. The point is to see how I'm doing in the parts of my life that matter to me and leave room to be a person. The goals and the motivation are yours. TALOS helps you keep a record you can come back to.",
  "Setting seasonal goals taught me to focus on a few areas at a time and build systems I could follow even on days I didn't feel particularly motivated. That took enough self-awareness to decide what was worth tracking, look back at what I'd actually done, and adjust when something wasn't working.",
  "Once those systems started helping me get the outcomes I wanted, keeping up with the tracking itself became a chore. Recruiting lived in a spreadsheet and my résumés lived in Overleaf. Weight, seasonal goals, and LeetCode were all in Notes. I logged calories in a Gemini chat that would forget a food I'd eaten two weeks earlier and say things like, ‘Eating this cookie is a masterclass in cutting!’",
  "Even typing out an entry started to feel like work. That's why TALOS has Chat. I wanted to send something as short as ‘168.4,’ ‘chipotle bowl,’ or ‘applied to Stripe’ and get on with my day. When I sit down to review a season, I can spend that time reflecting on what happened and what I want to change.",
  "TALOS is a phone-first web app you can add to your home screen. It's in a small invite-only beta, and each person has their own account and tracking history. Home shows your trackers and their stats. You can rearrange the cards, move occasional trackers into Once in a while, and hide trackers while keeping their history.",
  "Chat can route a short message to the right tracker. When something needs clarification, Chat asks you to confirm or fill it in. Food estimates are shown as a range for you to review. You can undo saves and log by hand in any tracker. For the owner, typing EOD in Chat starts the end-of-day questions.",
  "The Claude connector can log entries and pull up summaries, and the Chrome extension can save job postings. The owner also has Watch, which brings together the outside information they chose (weather, teams, headlines, calendar), Finances for checking and spending, Gmail-based application updates, and Calendar logging. Settings is where you manage trackers, targets, reminders, setup, exports, and feedback.",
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
  /** Only the owner has it (for now), so the plain-language page (lib/howTalosWorks.ts) needn't cover it. */
  ownerOnly?: boolean;
}

/** Every tab, in the order the app shows them. */
export const ABOUT_TABS: AboutTab[] = [
  { key: "chat", label: "Chat", where: "Bottom bar", about: "Logs to any tab from one short message. The microphone lets you dictate a message. The owner can pick a tracker before sending. Standalone queries like \"today\", \"totals\" or \"week\" return a factual status card directly from your data without calling a model. For the owner, \"EOD\" asks the end-of-day questions set in Settings > End of day. Chat history and API usage are in Settings > Advanced. With AI switched off for your account (Settings > AI) Chat is called Quick log and its + button opens Log by hand. Over the day's or month's Claude limit, Chat says so and when it resets." },
  { key: "weight", label: "Weight", where: "Home", about: "Daily weigh-ins with notes, weekly averages, a chart, phases, and breaks (trips, weeks away) marked on it. Exports as a spreadsheet, optionally with every Lifts set." },
  { key: "lifts", label: "Lifts", where: "Home", about: "Workouts from Liftoff or Hevy: export a CSV in either app, then Import it on the Lifts screen or paste it into Chat; code tells the apps apart by the header, checks every line, then saves the sets (importing the same workout again replaces it). Hevy weights in kg are converted to lb, and its warm-up sets are kept but left out of the 1RM. Search or pick an exercise (grouped Push, Pull, Legs) to see its estimated 1RM over time (weight × (1 + reps ÷ 30), each session's best set; most reps for bodyweight work), then each week's workouts day by day, as exported. It's a tracker of its own, with its own Home card and its own switch (hidden separately from Weight), and starts grouped with Weight." },
  { key: "nutrition", label: "Nutrition", where: "Home", about: "Calories and protein per day against targets set in Settings > Targets (the suggested protein is 0.7 g per pound of body weight). Food log, Saved meals and Foods (the library) are three trackers with a card each, and the one Hide switch for Nutrition covers all three. Saved meals are also under Settings > Logging. Log one-off foods, saved meals (with ingredients, and an optional price or a linked saved spending that also logs spending), or foods from the library. In Chat and the Claude connector, a food without numbers that isn't saved can be proposed as an estimate range, saved at the midpoint (or with your own calories and protein via Edit in Chat) only after you confirm." },
  { key: "runs", label: "Runs", where: "Home", about: "Distance, time and pace for each run, with weekly mileage." },
  { key: "applications", label: "Applications", where: "Home", about: "Job applications sent and their status (the statuses are your own list: add, rename, reorder, remove), plus a To apply list of postings with reminders. + adds a role (company, position, link, the pasted job description) and Save and tailor goes straight to Tailor resume, where Mark applied ends the path. Each job's page edits everything about it and keeps its job description, a Copy as prompt for tailoring a resume in the AI assistant you use (it lists what goes in: the job description, the resume you choose, a base or one already saved for that job, the company and the role, and nothing else; no model is called; its wording editable right there with Edit prompt), the resume files used, and attachments: files (up to 10 MB), notes and links. Postings can come in from the Chrome extension, and Inbox updates propose status changes from Gmail." },
  { key: "callbacks", label: "Callbacks", where: "Home", about: "Recruiter screens, assessments, interviews and follow-ups: scheduled ahead (date, optional time and time zone, round, where, who, notes, a reminder; reschedule, cancel or mark held, each kept in its history) or logged after, with scores, outcomes, your debriefs and a thread of updates. A job's events show on its page." },
  { key: "prep", label: "Preparation", where: "Home", about: "A log of what you do to get ready for interviews: each entry has a date, an activity of your own list (add, rename, archive, reorder), and optionally minutes, an amount, notes, resources and the job it was for. Below the log, a section for each software-engineering tracker you have on (LeetCode, System Design Mocks, AI-Assisted Mocks), each a line of counts that opens the tracker, and What you did, over a period you pick, counts the log's entries and minutes, LeetCode problems and mock rounds: effort only, since what came back is on Callbacks. Its Home card counts entries this week and carries those trackers' numbers as rows you pick. A switch of its own, in the Recruiting section of Settings > Trackers; with it off and a tracker on, Preparation still shows, holding just that tracker." },
  { key: "contacts", label: "Contacts", where: "Home", about: "People you meet in a job search, added by hand: recruiters, referrals and others, each linked to the jobs they're about, with dated conversations and one follow-up reminder at a time. Not a CRM: nothing is imported, scored or sent. A switch of its own, in the Recruiting section of Settings > Trackers." },
  { key: "leetcode", label: "LeetCode", where: "Preparation", about: "Optional, for software-engineering interviews: turn it on under Preparation in Settings > Trackers. Problems worked on, with result, hints used, minutes, notes, difficulty and topic, weekly counts, and a redo queue for ones to try again." },
  { key: "sysdesign", label: "System Design Mocks", where: "Preparation", about: "Optional, for software-engineering interviews: turn it on under Preparation in Settings > Trackers. Summaries of mock system design rounds, pasted in after each one." },
  { key: "aiassisted", label: "AI-Assisted Mocks", where: "Preparation", about: "Optional, for software-engineering interviews: turn it on under Preparation in Settings > Trackers. Summaries of mock AI-assisted coding rounds (coding with an AI assistant allowed)." },
  { key: "behavioral", ownerOnly: true, label: "Behavioral Mocks", where: "Preparation", about: "Optional, for software-engineering interviews: turn it on under Preparation in Settings > Trackers. Full mock behavioral rounds. Give the role, and optionally the company and the job description (PDF or pasted); an Architect model writes one tailored question for each of six areas (conflict, failure, ambiguity, leadership, ownership, teamwork), plus \"Why this company?\" if you want it, each with a rubric and a target length. Answer each out loud with the mic while a clock counts up; a Grader model grades the content, and the app takes off a Yap Penalty (1 point per full 15 seconds over the target, at most 3). The summary has the overall score; copy the full scorecard as Markdown, or any question's second-opinion prompt for another model. Which model plays each role is set in Settings > Behavioral mocks. The owner's only for now." },
  { key: "resume", label: "Resume", where: "Home", about: "One page and one card with a switch of its own (Recruiting, in Settings > Trackers), starting in the Recruiting group. Documents comes first and folds out in place: your resumes, CVs, cover letters, portfolios and other files, by kind, each with a working copy and its versions, Upload document, and files already on applications to copy in; each document opens on a page of its own. Below it, optional and only for building a resume from reusable sections instead of uploading one (nothing there is needed to use Documents or Applications), four rows, each saying in one line what it holds and opening its own page: Base resume, the base for each template you add, edited with the same builder as Tailor resume and saved as the base every new one starts from; Bullet bank, where a bullet that probably wraps in the template's font is flagged (an estimate; saying how many lines it really took in Overleaf calibrates that template), as it is in the builder; Templates, their LaTeX; and Files & prompt, the Copy as prompt wording, base text and resume files. Each job page links to the builder as Build from sections (advanced). Kept out of chat and the review packet, and no model is called." },
  { key: "personal", label: "Personal Journal", where: "Home", about: "Personal journal entries in your own words. Journals lists every entry, with a row of category chips at the top (All, Uncategorized, Personal, then each custom category) to filter it, and each entry shows its category. Custom categories you create (the + New chip, on Journals or in the entry editor) get a card each, join the Journals group if you have one, and work right away in Chat and the Claude connector, like Personal." },
  { key: "journal", ownerOnly: true, label: "Work Journal", where: "Journals", about: "Notes on work: what was done, learned, and decided. A category inside Journals (the Work chip), not a card of its own. The owner's only (other accounts add custom categories instead)." },
  { key: "content", ownerOnly: true, label: "Content", where: "Journals", about: "Ideas for content to make. A category inside Journals (the Content chip), not a card of its own. The owner's only (other accounts add custom categories instead)." },
  { key: "experiences", label: "Recommendations & Experiences", where: "Home", about: "Two trackers, Recommendations and Experiences, each with a card, starting grouped. Recommendations is things people recommend (books, podcasts, movies & TV, music, restaurants, travel, hobbies, wellness routines, career strategies, financial moves), grouped by category (your own list) as a checklist with who recommended each. Checking one off moves it to Experiences, the archive (the other tracker), with an optional note and 1–5 rating. Chat adds them (\"add Atomic Habits to books, recommended by Sarah\") and checks them off (\"I finished Atomic Habits\")." },
  { key: "chess", label: "Chess", where: "Home", about: "Your chess.com games and ratings, once your chess.com username is set in Settings > Features (rapid, blitz, bullet), read live: a day's record and games, each rating's change, and a summary of that day's week. Starts hidden for new accounts (show it in Settings > Trackers). Games aren't stored; a note on a game is, written here or by Claude through the connector after a game the owner talked through. Export gives every game since Dec 2, 2026, when the owner started reviewing games here, with the notes (optionally with each game's moves)." },
  { key: "github", ownerOnly: true, label: "GitHub", where: "Home", about: "Your commits, read live from GitHub and never stored: this week, this month and the past year, the last 30 days, each repository's count and the latest commits. GitHub counts each repository's main branch only. The Home card shows this week's commits. The owner's only." },
  { key: "learning", ownerOnly: true, label: "Learning", where: "Home > Once in a while by default", about: "AI-built curriculums. Give a topic, where you're starting from, which days you'll study and optionally a finish-by date (\"6 weeks\" or \"Dec 20\"); an Architect model (Claude Sonnet 5.5) writes the modules, each with a diagram and 3 or 4 bullets. Each lesson is a Socratic chat with a Tutor model (Claude Haiku 5.5) that marks the module complete once you've shown you get it (or use Mark done). Recalibrate rewrites the rest more gently when you're stuck. Missed days shift the schedule (with a finish-by date it shows whether you're on track); today's lesson shows at the top of Watch. The owner's only for now." },
  { key: "longterm", label: "Seasons", where: "Home", about: "Always on. Seasons (a semester, a summer, a break), each with its plan written at the start (guided goals or free text) and dated updates and reviews along the way." },
  { key: "reminders", ownerOnly: true, label: "Long-Term Reminders", where: "Home > Once in a while by default (owner only)", about: "Things to remember months out. Each waits here until its \"show from\" day, then joins the reminders banner. Everyday reminders sit at the top of Home." },
  { key: "recurring", ownerOnly: true, label: "Recurring Reminders", where: "Home > Once in a while by default (owner only)", about: "Reminders that repeat: every day, on chosen weekdays, on a day of the month (a day past the month's end falls on its last day), or on a day of the year. On each day it falls on, the reminder joins the reminders banner with a Repeats tag, due that day, and is done or dismissed like any other. While one is still open the next isn't added, so missed days never stack up. Each shows when the next one shows up; tap it to edit or delete it. The Friday \"Update your work journal\" reminder is one of these." },
  { key: "letters", label: "Future Letters", where: "Home > Once in a while by default", about: "Two trackers, Sealed letters and Opened letters, starting grouped as Future Letters. Letters to your future self, with pictures. Seal one for a date and it unlocks at the same time of day it was sealed and is emailed to your account email; until then only its dates show, and the text never leaves the database. Old FutureMe letters can be pasted in with the text hidden." },
  { key: "portfolio", ownerOnly: true, label: "Portfolio", where: "Home > Once in a while by default", about: "Three trackers (Projects, Timeline, Experience), starting grouped as Portfolio, that edit the public portfolio site's projects, timeline and experience cards; saves go live after the site rebuilds. The owner's only." },
  { key: "watch", ownerOnly: true, label: "Watch", where: "Bottom bar (owner only for now)", about: "Brings together the outside information you chose in one place, read-only, updated when you tap Refresh in one (it doesn't update on its own). Owner-only for now. Settings > Watch says what it is, turns it off (which hides the bottom-bar tab and keeps everything added) and links here. A new account starts with none; + adds one (job postings only while Applications is in use, Google Calendar for the owner only, Boston MBTA last). Each source can be hidden (kept under Hidden, turned back on in its settings) or deleted for good with everything it saved, from its settings or with × in the list (What's on Watch, top right, or Hidden); deleting asks first and offers Hide instead. Its tabs are listed below." },
  { key: "finances", ownerOnly: true, label: "Finances: Accounts", where: "Bottom bar (owner only)", about: "Checking balance and transactions, synced from Plaid or entered by hand; a transaction can be added to Spending in one tap. Kept out of chat and the review packet. The owner's only." },
  { key: "spending", ownerOnly: true, label: "Spending", where: "Finances", about: "What you spend, by category (your own list), this month and over a rolling window (30 days unless changed), counted from a start date you set. Part of Finances, so the owner's only. Logged by hand, from chat or the Claude connector, from a bank transaction, or from a saved spending; a saved spending can be linked to a saved meal so logging either logs both, with one Undo." },
  { key: "subscriptions", ownerOnly: true, label: "Subscriptions", where: "Finances", about: "Recurring subscriptions with their price and cadence; added or cancelled by hand or from chat." },
  { key: "eod", ownerOnly: true, label: "End of day", where: "Settings", about: "The questions \"EOD\" asks in chat, the hour its button appears (it stays until 4 AM), and where each answer goes: a tab (saved through that tab's chat tools when you tap Save EOD) or kept under its question. The owner's only for now: for anyone else Chat answers \"EOD\" with a short note that it isn't available, and /api/eod and Save EOD refuse them." },
  { key: "inbox", ownerOnly: true, label: "Inbox updates", where: "Settings > Applications", about: "The owner's only (Settings > Applications > Inbox updates). Scans Gmail (read only) for application emails, once Google is switched on in Settings > Integrations. Claude labels each one (rejection, OA, interview…), code checks the company is really in the email, and a banner proposes the change to Applications for a yes." },
  { key: "extension", label: "Chrome extension", where: "Settings > Integrations", about: "\"Send this job to TALOS\", an optional Chrome add-on for a laptop or desktop: captures a job posting as an application or a to-apply item, or saves it onto a to-apply item already in TALOS, catching duplicates, with Undo. Connect on Settings > Integrations > Chrome add-on (also under Settings > Applications) signs it in with one click (a revocable token, never shown); a token can still be made and pasted instead. On a computer, the Applications screen offers it in one quiet, dismissible line until it's connected. On a phone, its page says to connect from a computer." },
  { key: "connector", label: "Claude connector", where: "Outside the app", about: "An MCP server Claude can use to log weight, food (typed, saved or estimated from a photo), spending (and fix a logged one), saved meals and foods, applications, callbacks, LeetCode, reminders, journals (write-only: it can add an entry to any journal but never read one back) and (the owner's only) Talos Improvements; read today's totals, week and period overviews, the redo queue and an interview-day sheet; find a recent chess.com game and write a review note on it from what the owner said while playing; and undo its last write. Anyone with an account can connect Claude to their own TALOS, optionally, from Settings > Integrations > Log from Claude or Gemini: add a custom connector with the address ending in /api/mcp, sign in, and approve. Onboarding never asks for it. For the owner, tools Claude proposes wait in Settings > Talos > Custom tools until you read and enable them (needs the Custom tools switch in Settings > Features)." },
  { key: "export", label: "Export", where: "Settings > Data", about: "Settings > Data > Export trackers copies several tabs' exports at once as one markdown text, each tab's section as its own Copy as markdown gives it. Also in Settings > Data: Export review packet, the JSON backup and Import applications (CSV)." },
  { key: "home-cards", label: "Dashboard cards", where: "Settings > Talos", about: "Picks which rows each card on Home shows; an untouched card shows its defaults." },
  { key: "talos", ownerOnly: true, label: "Talos Improvements", where: "Settings > Talos", about: "A checklist of ideas for improving Talos itself. The owner's only: everyone else sends ideas from Settings > Help > Send feedback." },
  { key: "weekly-email", label: "Weekly email", where: "Settings", about: "A digest emailed each week to your account email, on the day and hour picked: open reminders and a summary of the last 7 days, with each section switchable." },
  { key: "ai", label: "AI", where: "Settings", about: "Your choice to use Talos with or without AI, switched in Settings > AI (the owner's always stays on). Off: nothing you write goes to an AI model, Chat becomes Quick log (a weigh-in, a saved meal's name or a \"journal:\" note; anything else points to the + button), and the Claude connector, label scan and Inbox updates go away. Your entries stay as they are, and switching it back on brings those back. Each switch offers Undo." },
  { key: "notifications", label: "Notifications", where: "Settings", about: "Push notifications to the installed app, turned on per device (on iPhone, from TALOS opened from the Home Screen): overdue reminders, repeated every few hours while they stay overdue; a daily digest of jobs not yet applied to; each finished chess.com game, which opens its note; and a nudge at a chosen hour on days nothing has been logged yet. Each kind can be switched off, with quiet hours when nothing is sent." },
  { key: "account", label: "Help and Account", where: "Settings", about: "Your account (at the top of Settings) shows the email, sign-in method and role of the account you're on, signs out this device only and forgets what this browser kept for you. Delete account (not offered to the owner) asks you to type DELETE, then disconnects Google, removes your files and every row of yours for real, and removes your sign-in; it's the one thing in Talos that doesn't soft-delete. Send feedback writes a message to the owner (with the page you came from unless you turn that off; the owner gets a push), and \"Something broken? Text me\" opens a text to the owner when a support number is set." },
  { key: "owner-tools", ownerOnly: true, label: "People, Errors and Feedback", where: "Settings > Talos", about: "The owner's only. People (Settings > Talos > People) is everyone in the beta on one list, one row per person: a beta candidate, their invite and their account, matched by email, each at a stage (Candidate, Invited, Signed up, Passed or Disabled) with a filter by stage, a Feedback view and an export. The + adds someone by name and/or email, and with an email can invite them at once and share their personal invite link, which carries a code so they can sign up from another address. A person's page shows what applies: their candidate status, notes, feedback and timeline; their invite (code, Share link, Remove); and their account, with when it joined and was last active, its rough Claude cost and its caps (editable), and Revoke tokens, Disable (it's paused and can't sign in) and Re-enable. It can also switch a person's AI off (or start them that way from their invite), the same switch each person has in Settings > AI: nothing they write goes to an AI model, Chat becomes Quick log (a weigh-in, a saved meal's name or a \"journal:\" note; anything else points to the + button), and the connector, label scan and Inbox updates go away. Errors groups the server errors, cron failures and screen crashes of the last 30 days by kind and by who they hit; a new kind pushes an alert to the owner. Feedback (Settings > Help) is everyone's messages, marked read there. Copy user context (Settings > Data) copies General as a beta user sees it (owner-only features left out), for planning chats, and Copy app context (Settings > Data) copies General + Technical together, followed by the product docs: what's in progress now, the product principles and privacy boundaries, past decisions and the roadmap." },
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
  /** "Runs (Home, archived)"; empty for General. */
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
