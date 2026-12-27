# TALOS — decisions

Newest first. Read this before changing direction on something, so you don't undo a choice.
Add a row when a decision is made or changes; mark the old one superseded rather than deleting it.

Dates: "unknown" means the inputs don't say when it was decided. "built" means only the date
it landed in the code is known. Sources are the Dec 23, 2026 product handoff (not committed),
the repo and its commits.

| Date | Decision | Reason | Status |
|---|---|---|---|
| 2026-12-27 | Weight keeps on-screen text to a minimum: no how-to line under the chart, no explanation under the History tabs, the + menu shows names only with an ⓘ for what each is. Go to jumps only on Go or Enter. | The owner found the explanations noise, and the page jumping while still picking a date unwanted. | active. On `prestaging`. |
| 2026-12-27 | Weight's floating + opens a menu (Weigh-in, Note, Phase, Break) instead of adding a weigh-in in one tap; no separate Add button by History. | The owner's call during 10D: one obvious place to add anything on Weight, worth the extra tap for a weigh-in. | active. On `prestaging`. |
| 2026-12-27 | LeetCode, System Design Mocks, AI-Assisted Mocks and Behavioral live inside Preparation: sections on its screen, options under Preparation in Career setup and Settings > Trackers. Home has one Preparation card for everyone, the owner included; the old cards map to it (four rows by default). Their data, screens, exports and connector tools stay as they were. | The owner found Preparation and the separate SWE trackers overlapping and confusing; one place to get ready, with the SWE tools as optional parts of it. | active. On `prestaging`, no migration. |
| 2026-12-27 | End of day is owner-only for now. A user's "EOD" message is answered on the device ("isn't part of the beta yet") and never sent. Their saved questions and answers stay. | The owner's call. Answering on the device keeps day-summary text, often journal-like, away from the model. | active. On `prestaging`. |
| 2026-12-27 | With private journals on, Chat history keeps "Private journal entry" instead of journal words, and the readable copies left from before turning it on (Undo history, soft-deleted rows, past Chat messages) are erased once encryption finishes. Undo can't go back past that point, and Undo right after turning it on refuses the re-saves. | "Only you can read them, not even TALOS" should be true of everything the server keeps. | active. Chat history on `prestaging`; the erase is building. |
| 2026-12-26 | Journals and Seasons can be end-to-end encrypted: optional per account ("Keep my Seasons and journals private", on by default on onboarding's Seasons intro), passkeys only (WebAuthn PRF, no passphrase), a recovery key shown with Copy and Save and viewable again in Settings, unlock once per device. Nobody can recover entries if every passkey and the recovery key are lost. Future letters come next; no turning it off in the first version. | Make "only you can read them" true even against a database leak or the owner, not just a rule about AI. | active. Screens on `prestaging`; the core is building. |
| 2026-12-25 | Bare `/tabs/recruiting` opens the Recruiting overview: inside the Recruiting group when there is one, on its own otherwise. Home's new recruiting rows start off. | Focused job seekers have no Recruiting group; existing Homes shouldn't gain rows. | active. On `prestaging`. |
| 2026-12-25 | Preparation, Contacts and Resume get their own on/off switches instead of following Applications. | The owner's call during 9H: Career setup should be able to turn each module on or off. | active. On `prestaging`, with migrations; accounts with Applications hidden get the three hidden too, so no Home changes. |
| 2026-12-25 | Home's Callbacks card counts held events only (interviews, assessments, recruiter screens marked held), labels name the period. New rows (applied this week, interviews held this month…) are opt-in. | Honest counts, effort apart from outcomes (9H-05). | active. On `prestaging`. |
| 2026-12-24 | The Claude connector can't read any journal. It can still save what the user asks it to. | No AI reads journals. | active. On `prestaging`. |
| 2026-12-24 | Users can turn AI off and on themselves, as a setting. | A person who chooses not to use AI is a fully legitimate user. | active. On `prestaging`, with a migration. |
| 2026-12-24 | Applications don't ask for a resume name. The resume itself is saved with the application. | The user shouldn't have to write that down; it should be saved. | active. On `prestaging`. |
| 2026-12-24 | The development hub's phase letters (9A–9I) are the ones to use. | unknown | active |
| 2026-12-24 | The coordinator updates NOW.md after merging; builders don't edit it. | Avoid merge conflicts between parallel builders. | active |
| 2026-12-24 | The owner works with both Claude Code and Codex. Reviews are still done by builders. | unknown | active |
| 2026-12-23 | Recruiting (Phase 9) gets a physical, UI and product overhaul: usable by anyone running a job search, including nontech users, with the owner's power features kept and progressively available. | The existing tools are powerful but fitted to the owner's own software-engineering process. | active |
| 2026-12-23 | Phase 9 order: 9A (one profession-neutral opportunity model) first; 9B, 9C, 9E, 9F in parallel after it; 9D after 9C; 9G and 9H on the shared foundation; 9I last for migration and QA. | Avoid parallel, overlapping schema and shared-component edits. | active |
| 2026-12-23 | A saved job, an applied job and its later stages are one opportunity with history. Controllable actions are kept separate from outcomes. | One model every recruiting piece can link to; honest counts of inputs vs outcomes. | active (contract v1, `docs/recruiting/opportunity-contract.md`) |
| 2026-12-23 (built) | Document library: keep the exact version submitted with each application; no LaTeX requirement. | Make recruiting usable by anyone, including nontech job seekers. | active |
| 2026-12-23 (built) | Journals are one filing system: All entries, an optional user-made category, Uncategorized always usable. Categories are filtered views, not copies. Deleting a category never deletes entries. | Replace a set of isolated journal mini-apps. | active |
| 2026-12-13 (built) | Per-account no-AI mode: Chat becomes Quick log, and the connector, label scan and Inbox updates go away. | A person who chooses not to use AI is a fully legitimate user. | active. Who can switch it: see 2026-12-24. |
| 2026-12-11 (built) | Every row belongs to a user, enforced by RLS. | unknown | active |
| unknown | Automate the administration of life, not the experience of living it. | Resolves most tradeoffs; users should spend less time in the app. | active |
| unknown | No AI in journals or Seasons: not read, summarized, interpreted, or used to configure a dashboard. | The owner wants no AI in his journals at all. | active. Not fully met in code: see PRODUCT.md. |
| unknown | Seasons are back in onboarding, with a skip option. Welcome line: "Life happens in seasons." | Removing the defining idea made the product harder to understand. | active (built) |
| unknown | Seasons were removed from early onboarding. | An AI advisor warned about friction. | superseded by the row above |
| unknown | Home is the default screen; Chat is an input shortcut. | With Chat as the default, early testers saw a chatbot and didn't realize cards were navigable. | active (built: `/` redirects to Home) |
| unknown | Chat was the default screen. | unknown | superseded by the row above |
| unknown | Onboarding explains the purpose and Seasons before asking which areas to track. Areas are an explicit multi-select, never inferred from private writing. Customization is optional and changeable later. | unknown | active. Partly built: areas are asked before the Season step. |
| unknown | Text size is an optional Aa control on the welcome screen, not a required step. | unknown | active (built) |
| unknown | Three attention states for trackers: Home, Once in a while (for everyone), archived (history kept). Grouping is reversible presentation. | Let users consolidate as they add trackers, by choice, not imposed hierarchy. | active |
| unknown | Watch and Finances stay out of the average user's default experience. | Watch is optional outside information, not a new feed to consume. | active (owner-only today) |
| unknown | Nutrition: Food log, Food library, Trends. Today's totals and the weekly average stay visible in the daily view, over logged days only. | Don't bury weekly data in Trends; missing days aren't zero. | active (built) |
| unknown | Health setup separates an estimated maintenance value from a chosen target; targets are optional and editable, and tracking without targets is allowed. No automatic target changes. | Avoid prescriptive coaching. | active |
| unknown | Food search uses USDA and Open Food Facts; branded accuracy is judged against labels, not record counts. | Testers rely on finding the exact branded products they buy; incorrect data was real feedback. | active. Coverage still needs validation. |
| unknown | No marketplace of systems now. | Sharing, permissions and monetization are unresolved. | open |
| unknown | Native mobile app vs PWA. | Real users struggled with PWA install. Improve install and mobile behavior first, measure, then decide. | open |
| unknown | Business model. | None settled; the current milestone is useful independent beta adoption. | open |
| unknown | Journal threads (from an earlier project) as a future extension. | unknown | open, not a commitment |
| unknown | Builder branches → `prestaging` → `staging` → `main`; migrations reach prod only through `npm run ship`. | Keep prod working; the owner checks every batch on staging. | active (see CLAUDE.md) |
