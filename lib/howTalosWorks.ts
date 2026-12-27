// The plain-language "How Talos works" page (Settings > Help). Pure data for a brand-new user:
// no jargon, and each section names the exact button or Settings path. Keep it in step with
// lib/about.ts: tests/unit/howTalosWorks.test.ts fails when a tab a regular user has isn't
// mentioned here (tabs marked ownerOnly in ABOUT_TABS are exempt).

export interface HowSection {
  id: string;
  title: string;
  /** The closed row's one line: what the section answers, in a few words. */
  summary: string;
  /** Short paragraphs. */
  body: string[];
  /** Example messages to type in Chat, shown as a list. */
  examples?: string[];
  /** "owner": the owner only. "watch": the owner, and everyone once Watch opens to beta users. */
  gate?: "owner" | "watch";
}

export const HOW_TALOS_WORKS: HowSection[] = [
  {
    id: "what",
    title: "What Talos is",
    summary: "Your private log, fed mostly by Chat",
    body: [
      "Talos is your personal log for the things you track: weight, food, runs, job applications, journals and more. Everything lives on Home, and everything is yours alone.",
      "The fastest way in is Chat: type a short message and Talos files it in the right place. Add Talos to your phone's home screen to use it like an app. Text size and theme are in Settings > Appearance.",
    ],
  },
  {
    id: "chat",
    title: "Logging with Chat",
    summary: "Type what happened; Talos files it",
    body: [
      "Tap Chat in the bottom bar (or Log with Chat at the top of Home), type what happened, and send. Talos picks the tracker and fills in the details. If it isn't sure, it asks you to confirm or pick first. Nothing saves silently wrong.",
      "The empty Chat shows example messages for the trackers you use. Tap one to edit it before sending.",
      "Every save has Undo in the bar that appears right after. Typing today, totals or week shows a summary straight from your data. If Chat is called Quick log, AI is switched off for your account (Settings > AI): it saves weigh-ins, saved meals and journal: notes, and the + button opens Log by hand.",
    ],
    examples: ["168.4", "chipotle chicken bowl", "ran 3 mi in 27:30", "applied to Stripe", "remind me to call dentist tomorrow"],
  },
  {
    id: "home",
    title: "Home and your trackers",
    summary: "A card per tracker, some grouped",
    body: [
      "Home has a card for each tracker. Tap a card to open it and see your history, charts and the form to add entries by hand.",
      "Weight keeps daily weigh-ins and a weekly average chart. Lifts has its own card: import a Liftoff or Hevy CSV export on the Lifts screen, or paste it into Chat, to save your workouts. Nutrition tracks calories and protein against the targets in Settings > Targets (Food log), with Saved meals and Foods as their own cards, and Runs tracks distance and pace.",
      "Applications (jobs you applied to, and ones to apply to), Callbacks (recruiter screens, assessments, interviews and follow-ups, scheduled ahead or logged after) Preparation (what you did to get ready, such as role research or interview practice) and Contacts (people you meet, with follow-ups) are cards, each with its own switch in Settings > Trackers. Trackers for software-engineering interviews (LeetCode, System Design Mocks and AI-Assisted Mocks) are optional sections of Preparation: turn any of them on under Preparation in Settings > Trackers, and Preparation shows a line for each that opens it, with their numbers on its card. Resume, its own card and switch, holds Documents, the resumes and other files you upload and send, and four more pages, entirely optional, for building a resume from reusable sections instead: a base resume, a bank of bullets, templates, and your files and prompt.",
      "Journals is one card holding every entry, with category chips (your Personal Journal among them) to filter them; the + New chip makes more categories, each with a card. Recommendations is a checklist of things people told you to try, and Experiences is where the ones you did end up. Seasons is the plan for a stretch of time such as a semester, shown at the top of Home. Future Letters, in Once in a while, are letters to yourself that unlock on a date you pick: Sealed letters and Opened letters are separate cards. Chess shows your chess.com games once you enter your username in Settings > Features (and show it in Settings > Trackers if it's hidden).",
      "Cards that belong together start in groups, such as Weight (with Lifts), Recruiting and Nutrition. A group is one card on Home that opens one page with a switch across the top. See Editing your dashboard to make, change or break up groups.",
      "Reminders sit at the top of Home: tap Add, or just tell Chat.",
    ],
  },
  {
    id: "dashboard",
    title: "Editing your dashboard",
    summary: "Reorder, group or hide cards",
    body: [
      "On Home, tap Edit dashboard. Your cards keep their stats while you edit. Drag a card by its handle to reorder it, or open its ⋯ menu to move it earlier or later, pick which stats it shows, or move it to Once in a while to fold away something you check only now and then. It keeps working in Chat and by hand. Tap Done to keep your changes, or Cancel to drop all of them.",
      "To hide a tracker you don't use, go to Settings > Trackers and switch it to Hidden. It leaves your dashboard, Chat stops logging to it, and your history stays. Hidden trackers wait in the Hidden trackers list at the bottom of Home: while editing the dashboard, tap Dashboard or Once in a while to bring one back, or switch it to Shown in Settings > Trackers.",
      "To group trackers, tap Edit dashboard, then Create group (or Add to group in a card's ⋯ menu), tick the trackers, name it and choose an icon. A tracker that's already in another group moves to the new one. Use Edit group, in the ⋯ menu or on the group's page, to rename it, change its icon, add or remove trackers, drag them into the order you want, or choose which stats show on its Home card. Ungroup puts every tracker back on Home as its own card, and it stays that way. A tracker can be in one group at a time.",
      "Settings > Talos > Dashboard cards picks which rows each card shows.",
    ],
  },
  {
    id: "by-hand",
    title: "Logging by hand",
    summary: "Every tracker has its own form",
    body: [
      "Every tracker works without Chat. Open its card from Home and tap the + (or the add button) to fill in a form. Tap an entry to edit or delete it. Saved meals, with their calories and protein, live under Settings > Logging.",
      "Settings > Notifications turns on reminders and a daily nudge on this device, and Settings > Weekly email sends a summary of your week to your account email.",
    ],
  },
  {
    id: "watch",
    title: "Watch",
    summary: "Weather, teams, headlines and more",
    gate: "watch",
    body: [
      "Watch brings together the outside information that's relevant to you in one place: the weather where you are, a team you follow, headlines, job postings, trains, newsletters or your calendar. It shows only what you add. Tap + to add something, open it and tap Refresh for the latest. Hide or delete one from its settings.",
      "Watch lives in Settings > Watch, where you can turn it off. Turning it off hides Watch and keeps everything you added, so turning it back on brings it all back.",
    ],
  },
  {
    id: "connect",
    title: "Connecting Claude and the Chrome extension",
    summary: "Claude connector, Chrome extension",
    body: [
      "The Claude connector lets Claude log to and read from your own Talos. In Claude, add a custom connector with your Talos web address followed by /api/mcp, sign in, and approve. Then you can tell Claude \"log 168 lb\" or ask what you ate today.",
      "The Chrome extension, on a laptop or desktop, saves a job posting to Applications with one click. Open Settings > Applications > Extension and tap Connect extension to sign it in. On a phone that page asks you to connect from a computer.",
    ],
  },
  {
    id: "data",
    title: "Your data",
    summary: "Private, exportable, AI optional",
    body: [
      "Your data is private to you. Other people with accounts can't see it, and the owner has promised not to look unless you ask (see the privacy page).",
      "It's yours to take: Settings > Data > Export trackers copies your history as text, Export review packet copies a summary, and the JSON backup downloads everything. The same Data page imports applications from a CSV file.",
      "You can use Talos without AI: turn it off in Settings > AI. Then nothing you write goes to an AI model, Chat becomes Quick log, and the Claude connector, label scan and Inbox updates go away. Your entries stay as they are, and you can turn AI back on there any time.",
      "Hiding a tracker (Settings > Trackers) keeps all its history. Deleting an entry removes it from the app, and Undo brings it back right away. Deleting your whole account is the only thing that erases data for good: Settings > Your account > Delete account asks you to type DELETE first.",
    ],
  },
  {
    id: "help",
    title: "Getting help",
    summary: "Send feedback to the owner",
    body: [
      "Settings > Help > Send feedback sends a message straight to the owner. If something is broken, use Something broken? Text me when it's there.",
      "Settings > Advanced > About Talos describes every tracker in more detail, and API usage shows how much Claude you've used.",
    ],
  },
  {
    id: "owner",
    title: "Just for the owner",
    summary: "Finances, Inbox and the admin pages",
    gate: "owner",
    body: [
      "Finances in the bottom bar covers checking, spending and subscriptions. Inbox updates, in Settings > Applications, proposes application statuses from Gmail. Work Journal and Content sit beside Personal in Journals. Learning, Behavioral Mocks and Long-Term Reminders are owner-only for now, and so is End of day: Settings > End of day sets the questions Chat's EOD message asks each evening.",
      "People, Errors and Custom tools are in Settings > Talos, and the technical write-up is in About Talos.",
    ],
  },
];
