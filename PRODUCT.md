# TALOS — product

What TALOS is and the lines it holds. Read this before product or design work. For how the
app works today, see Settings > About (source: `lib/about.ts`, `lib/aboutTechnical.ts`). The
code wins on what exists; this file wins on what the owner intends.

## What it is

TALOS started as the owner's personal infrastructure, not as a startup idea. People asked how
he had changed his life and asked for help doing something similar. TALOS is his attempt to
make the methodology accessible to others without making them live exactly as he does.

The moment it is for: someone thinks, "fuck it, I gotta lock in," opens TALOS, chooses what
matters to them for the next chapter, and has a useful place to run their systems. Three
months later they can have an honest conversation with their past self.

The app cannot do that work for them. It can't promise a transformation or manufacture the
desire to change. The underlying habits came before the app: don't imply TALOS causes results.

It is a phone-first web app in a small invite-only beta. Each person has their own account and
history.

## Who it's for

People who want to run a few parts of their life on purpose for a season: health, a job
search, reflection, habits. Early testers are people the owner knows, with deliberately
different needs. Some never used a tracker. Some already track with a spreadsheet, another app
or an AI chat. Some don't want AI at all. All are legitimate users.

## Principles

- **Automate the administration of life, not the experience of living it.** This resolves
  most tradeoffs. Logging and organizing records can be automated. Motivation, intentions,
  identity, judgment, writing and reflection stay human.
- **Less time in the app, not more.** No emotional dependence, streaks, compulsion loops or
  engagement tricks. *Less time managing your life. More time living it.*
- **Life happens in seasons.** Seasons are the philosophical center. Users name their own
  seasons, pick their own dates and write in their own style: a whole letter or three words.
  Guided goals, free text, the "we" voice and letters to a future self are optional prompts,
  never requirements.
- **Home is the destination; Chat is an input shortcut.** Logging by hand is as legitimate
  and as easy to find as Chat.
- **AI is optional and honest.** A person who chooses not to use AI is a full user. Users
  should be able to tell which parts are code and which are AI.
- **The user's autonomy over the impressive feature.** Preserve choice even when automating
  more would raise engagement or show off AI.
- **Systems, not one tracker.** A system is a chosen set of tools for a part of life. Grouping
  is reversible presentation, never a merge of records. Three attention states: Home, Once in
  a while, archived.
- **Facts, not verdicts.** Report inputs and outcomes separately. Missing days are not zero.
  No scores on a person's life.
- **Feels understated and personal.** Not a SaaS landing page, not a chatbot with tools, not
  a motivational coach, not a gamified habit app. Keep the purple and pink identity, readable.

## Privacy boundaries

1. **Seasons are not read by AI.** TALOS must not read, interpret, summarize, infer goals
   from, or use Season prose to configure a dashboard.
2. **Journals are not read by AI.** No AI in journals at all: no generated titles, analysis,
   prompts to write, or interpretation. A date-based journal view inside a season is fine:
   it selects records without reading them.
3. **Career AI only on what the user picks.** AI in recruiting is optional and targeted to
   career material the user chose, never journals or Seasons.
4. **Private writing stays out of model context by accident too.** That includes exports and
   any path that routes text through a model.

### Where the code doesn't meet these yet (checked 2026-12-24 on `prestaging`)

| Path | Today | Meets boundary? |
|---|---|---|
| Claude connector `read_journal_entries` | Removed (2026-12-24). No connector tool reads any journal. | Yes, on prod |
| Claude connector `period_overview` with a season | A season, by name or id, only sets the dates: Claude gets its name, dates and the figures, never its plan, updates or reviews (`lib/connector/overview.ts`). | Fixed on `prestaging` (2026-12-25), ready to ship to prod on its own. Not on staging or prod yet. |
| Every other connector tool, custom tools included | None returns Season, journal or Future letter text. `tests/unit/connectorPrivateText.test.ts` fails if a code tool does. Custom tools are SQL the owner enables, so the test can't see them: the two live ones (`fix_food_entry`, `beta_candidate_feedback`) read none of it. | Yes, but check each custom tool by hand before enabling it |
| Claude connector journal writes | The text passes through Claude because the user typed it there. Saved byte for byte. | By the user's choice |
| Chat with a journal chip or `journal:` prefix | Saved as typed, no model. A bare `journal:` asks which journal and never means Work; the receipt names the journal, not the words (11A, on `prestaging`). | Yes |
| Chat, journal text with no chip or prefix | Sent to Claude to classify. Since 11A (on `prestaging`) journals are no longer a target, so it can't be filed to one, but the text still reaches the model and can still be filed as a career note. | **No** |
| End of day, question by question | Journal answers saved as typed, no model (`lib/agent/eod.ts`). | Yes |
| End of day, one-shot `EOD: …` message | Sent to Claude to split, journal parts included. | **No** |
| Chat context | Sends custom journal *names*, not entries. No Season data. | Yes |
| Exports | Journal and Season exports are user-started copies; no model. The review packet and weekly email leave both out. | Yes |
| Onboarding | Tracker suggestions come from the areas the user picks, not Season text. | Yes |
| AI off | Stops every path above. Only the owner can switch it, per account (Settings > Talos > People). On `prestaging`, users can also switch it themselves in Settings > AI (needs a migration). Not on staging or prod yet. | Yes, once shipped |

## What we won't build

- Mandatory SMART goals, streaks, scores, achievement dashboards or automated assessments of
  someone's life.
- AI-generated plans, or AI that reads Seasons or journals.
- Prescriptive health coaching, or targets that change on their own in response to logs.
  Any automated recommendation needs a safety review first.
- Auto-applying to jobs or auto-sending messages. A full CRM.
- A requirement to use LaTeX, or any one profession's workflow, to job search.
- A generic blank-canvas database or workspace builder.
- A marketplace of systems, for now, just because it's an interesting eventual direction.
- Features tuned for engagement, AI usage or revenue over usefulness.
  People's activity counts (entries and latest date per tracker, owner-only) are for seeing
  whether trackers are useful, never for streaks, nudges, rankings or anything a user is shown.
- Marketing built on testers' names or feedback.
