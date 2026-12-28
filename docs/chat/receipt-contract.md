# Chat receipt contract (11B)

How every Chat reply is presented. It's presentation only: what gets written, action ids,
pending proposals, routing (11A) and Undo are unchanged. 11C builds on this.

## The rule

A Chat card is either a **record** of something the server confirmed, or a **question**
waiting on the user, or **data** read from the database, or an **error**. Only a card that
offers a model's reading carries TALOS's avatar and name. Everything else is built by code
and reads as a record, not as a chat reply.

A card says "saved" only when the server returned `kind: "saved"` for that write. Nothing is
shown as saved while the request is in flight (your message stays pending and the working
dots show), and a part of a write that didn't happen is an error card, never a check.

## The view type

`lib/chat/ReceiptView.ts`, built by `receiptOf(card)` (`lib/chat/receiptOf.ts`) from the card
alone:

| Field | Meaning |
|---|---|
| `state` | `saved`, `undone`, `needs_input`, `confirmation`, `summary`, `error` |
| `source` | `code`, or `model` when the card offers a model's reading |
| `title` | "Application saved", or the question's title |
| `value`, `detail` | the key value or record name; the rest worth a glance (status, date, macros) |
| `estimate` | the values are a model's estimate (to confirm, or confirmed) |
| `open` | still waiting on the user |
| `canUndo` | the write has an action id (or a Google Calendar event) and isn't undone |
| `tab`, `date`, `recordId`, `journalKey` | where the record lives, for View entry |

Saved cards get their value and detail from an optional `view` the tool sets from the stored
row (`lib/agent/SavedView.ts`), plus `tab` from `tabOf()`. A card with no `view` (older Chat
history, tools not yet given one) reads "Saved" with its `label`. A journal receipt reads
from 11A's `JournalReceipt` alone: journal name and day, never the words.

## Every card variant today, and its state

| Card `kind` | Made by | State | Source | Notes |
|---|---|---|---|---|
| `saved` | `commitCards()` (`lib/agent/run.ts`) after a tool's commit, `/api/confirm`, `/api/eod` | `saved` / `undone` | code | `undone` set on the client after Undo; follows Redo too |
| `journal_pick` | `journalCards()` (11A) | `needs_input` | code | "Which journal?"; nothing written until Save |
| `unsure` | `decide()`: the model's best readings, or a narrower "which saved meal?" | `needs_input` | model | |
| `missing` | a tool's check or commit: fields to fill | `needs_input` | code | |
| `ask` | the Chat page itself (end-of-day question) | `needs_input` | code | owner only |
| `quick_log` | AI off, rules couldn't settle it | `needs_input` | code | nothing saved; points to the + form |
| `warning` | a value that looks off, or "ask first" (calendar event) | `confirmation` | code | |
| `confirm` | an edit (application update, replacing a weigh-in) | `confirmation` | code | |
| `estimate` | `log_food_estimate`: the model's nutrition range | `confirmation` | model | `estimate: true` |
| `eod` | `/api/eod`: the model's split of end-of-day answers | `confirmation` | model | owner only |
| `left` | after food is logged: the day against targets | `summary` | code | |
| `today_status`, `week_status` | "today" / "this week" reads | `summary` | code | |
| `failed` | any failure, or a part of a write that wasn't saved | `error` | code | |

## How each state looks

- **saved**: `components/ReceiptCard.tsx`. A small check and the title ("Weight saved"), the
  value on its own line, then the detail (date, status, macros) with **View entry** and
  **Undo** at its end. No avatar, no "TALOS", no "Saved:" prose. Several receipts in one
  reply share one box, divided (`replyGroups()`), not one header each. Long values wrap.
  The actions drop below the detail when they don't fit.
- **undone**: the same, the value and detail struck through, "Undone" where the buttons were.
  Undo or Redo from anywhere (the card, the toast's Redo, another screen) updates it, through
  `onActionReverted()` in `lib/undo.ts`.
- **estimate**: an "Estimate" tag beside the title, and the value has "~" with its range.
  Typing exact numbers over an estimate saves an exact entry, with no tag.
- **needs_input / confirmation, open**: the card as before, bordered, with its icon and
  buttons.
- **needs_input / confirmation, answered**: collapsed to its title in small text. When the
  answer saved something, the receipt under it says so: the collapsed card doesn't say
  "Saved", "Confirmed" or "Picked" again. Only a close that wrote nothing says so:
  "Cancelled. Nothing was saved.", "Editing", "Skipped", "Stopped" (`closedNote()`).
- **summary**: a quiet panel (`rc-data`): no border, no icon, sans text.
- **error**: the red line. **Retry** only when nothing else in that reply was saved, so a
  retry can't log the saved part twice.
- **model source**: the avatar and "TALOS" on the reply's first model card only.

## View entry

`receiptHref(view, openable)` (`lib/chat/receiptHref.ts`). `openable` is the trackers Chat
offers this user (`visibleChatTabs`: archived and hidden modules, owner-only and Plaid gates
applied). There's no link when the tracker isn't openable, when the receipt is undone, or
when there's no known screen for the record.

| Record | Goes to |
|---|---|
| Application (saved or updated) | `/tabs/applications/<id>` |
| Food (any) | `/tabs/nutrition?date=<day>` |
| Weigh-in | `/tabs/weight` |
| Journal entry | the journal (`journalCategoryHref`): Personal, Uncategorized, a custom journal; Work only with the owner's Work chip |

Chat history has no View entry or Undo: it's read-only.

## Notes for 11C

- Build new card presentation on `receiptOf()`; add a case there for any new card kind
  (TypeScript makes the switch exhaustive).
- To give a tool a proper receipt, set `view` on its saved commit from the stored row
  (`weightView`, `applicationView`… in `lib/agent/tools.ts`). Don't parse `label`: it's kept
  as is for older history and the tests that pin it.
- A part of a write that didn't happen goes in `also` with `notSaved: true`. It becomes an
  error card.
- `source: "model"` is the only thing that brings back the avatar. Don't use it for code-built
  cards.
- Tools still without a view (subscriptions, saved meals and foods, Liftoff import, portfolio,
  calendar, recommendations, long-term reminders, content and Talos notes, EOD entries) read
  "Saved" + label. They're candidates for 11C.

## The save lifecycle (11C)

Built on the states above; nothing here changes what gets written. Code:
`lib/chat/lifecycleOf.ts` (the state of any card), `beginSave.ts` / `settleSave.ts` (pure
transitions), `runSave.ts` (sends the request), `openQuestion.ts` (the composer's pill).

| Lifecycle | Card | Looks like |
|---|---|---|
| `pending` | a question, no `saving`, no `error` | the open card |
| `saving` | `saving` set: the request to replay | the tapped button reads "Saving…", every button off, `aria-busy` |
| `retry` | `error` set | the open card, the reason in red (`role="alert"`) |
| `saved` / `undone` | a `saved` card | the receipt, which **replaces** the question in place |
| `answered` | `resolved` by an answer | collapsed title (only after a final failure, or older history) |
| `cancelled` | `resolved` cancelled / edit / skipped | collapsed, "Cancelled. Nothing was saved." etc. |
| `failed` | a `failed` card | the red line; `retry: false` on a tap's failure, so no Retry |

- **The server's id is the source of truth.** A question card's answer goes out under its
  proposal id (`/api/confirm`) or, for "Which journal?", the clientMsgId
  `<card id>:journal:<attempt>` (`/api/chat`). Both are idempotent: `/api/confirm` keeps the
  result cards on the claimed proposal (`args._result`) and gives them back (`replayed`) when
  the same id comes again, or `status: "working"` while the first is still committing;
  `/api/chat` returns a clientMsgId's stored response. So a response lost to the network is
  re-sent (about 30 s of tries) and replays, never writes twice. Only a failure the server
  answered spends a journal attempt.
- **A second tap sends nothing**: `beginSave` refuses a card already saving or closed.
- **One final state.** Anything written (or a follow-up question) replaces the question, in
  place, with the server's cards (ids `<card id>:<n>`, so Chat can focus the receipt). A
  refused fill value (`retryable`) keeps it open with the reason. A final failure (used,
  expired, refused) collapses it with the failure right under it. No answer at all: open
  again, "Couldn't reach TALOS, so this isn't confirmed. Try again: it won't save twice."
- **Reload mid-save**: `saving` is kept with the transcript; Chat sends the same request on
  load.
- **Reachable**: an open question scrolled out of view shows "Question waiting" above the
  composer; tapping it scrolls to the card and focuses its first button. When a save settles,
  focus moves to what replaced the card and a polite live region says the result.
- Transcripts from before 11C have no `saving`/`error`: they keep the 11B collapsed title.
