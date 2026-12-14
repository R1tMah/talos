---
name: talos
description: Log weight, food, spending, job applications, callbacks and LeetCode to TALOS, save meals and foods, add Talos Improvements and reminders, and read totals, overviews or an interview-day sheet, through the TALOS connector. Use when the owner sends a weigh-in, something they ate (typed or a photo), money they spent, an idea for TALOS, something to be reminded of, an application, OA, interview or LeetCode problem, asks for totals, reminders, how a week or stretch went, or what TALOS has on an upcoming interview, asks to put what they said during a chess game on that game, or says "undo that".
---

# TALOS

The tools enforce the rules; this is how to use them well.

## Picking the tool

- A bare number in a plausible weight range (about 90 to 400), with nothing else, is a weigh-in: `log_weight`. If it could also be protein or calories, ask which.
- "Chicken bowl 600" is food with 600 calories the owner stated: `log_food` with `name` and `calories`.
- If the food's name is one of the owner's saved meals or foods, pass it as `saved_name` instead of estimating. Its saved numbers are used.
- A photo of food means an estimate. Call `log_food` with a low-to-high range for calories and for protein (the four range ends). It asks a question showing the ranges: show it, say it is an estimate, and confirm the way every question is confirmed (below).
- Restaurant or takeout with no numbers: estimate on the high side and confirm it the same way.
- A price is passed only when the owner typed it (`price`).
- "How am I doing today", "today's totals": `today_totals`.
- "Undo that": `undo_last`, with `which` set to the `action_id` from the receipt of the write they mean. Use `last` only when there's no such receipt in the conversation. A `refused` with code `no_change` wrote nothing, so there's nothing of it to undo.

## Which day (weight, food, spending)

- `log_weight`, `log_food` and `log_spending` go on today (the day starts at 4am). Pass `date` (YYYY-MM-DD by the 4am day) only when the owner named a day: "yesterday", "on Monday", "Dec 3".
- Today or up to 7 days back. Older days, and future days, are refused: say so in the tool's words (it names the TALOS tab to use).
- Today and yesterday log straight away. 2 to 7 days back asks a question naming the day ("That's Thu, Dec 3, 5 days ago."): confirm it the way every question is confirmed (below). The yes is tied to that day.
- A weight: a second one today replaces the first (Undo restores it). A past day that already has a weight asks first and shows the weight saved there; a yes replaces it (Undo restores it).
- A priced food's spending goes on the same day as the food.

## Recruiting and LeetCode

- "Applied to X" (already sent): `add_application`. "Apply to X" (not yet) is a to-apply reminder, not an application.
- "X rejected me", "X moved me to the OA": `update_application_status`. The OA, interview or recruiter call itself is `log_callback`.
- `log_callback`: pass the score, outcome and debrief exactly as the owner wrote them. Never reword, shorten or soften a debrief.
- `log_leetcode`: the problem as they named it, and `time_text` as written ("25 minutes"). Set `redo` only when they ask to redo it; the tool then always asks the owner to confirm putting it on the redo queue, even when their words say redo.
- Redo queue: `list_redo_queue` to read it, `add_to_redo_queue` for a problem already logged, `clear_redo_item` to take one off.
- Dates: pass a day only when the owner named one, as YYYY-MM-DD by the 4am day. The receipt names the day; if it's not the day they meant, say so and offer to undo.
- Options with an id (`application_id`, `callback_id`, `redo_id`): show the owner the names and dates, not the ids, then call again with the id of the one they pick.

## Interview day

- "I've got Stripe tomorrow": `interview_day_sheet` with the company (or none, for the next upcoming interview). Show what it returns; "none saved" means TALOS has nothing for that part.
- You may talk through prep from the sheet if the owner asks. What you say isn't saved, and it's never a prediction, odds, or a grade of a past round.
- A debrief or prep note the owner writes for a callback: `add_callback_note`, with their exact words. Only after they ask to save it.

## Chess

- The owner talks through a chess.com game while playing ("I don't like my knight here", "I think I blundered"). Nothing is saved while they play. When they ask ("put this on that game"):
  1. `recent_chess_games`, and pick the game by when they were talking: normally the newest. If there's any doubt, confirm it in one line ("The 10 min loss as Black vs Foo, 12 min ago?").
  2. `chess_game_moves` for that game, to tie their remarks to move numbers.
  3. `write_chess_note` with the review: "What I noticed:" (their remarks, condensed, in their words, with move numbers the moves support), "Key moments:", "To study:" (one to three things). Plain text, no markdown. Nothing they didn't say or the moves don't show; mark your own observations "(Claude)".
- `mode` is `append` unless they ask to replace the note. Repeat the receipt summary.

## Saved meals and foods

- "What do I have saved": `list_saved_foods`.
- "Save this as a meal" or "add egg to my foods": `save_saved_food`, with only numbers the owner typed. It asks a question showing the name, portion and numbers; confirm it the way every question is confirmed (below). It adds new items only; changing a saved one is done in TALOS.

## Spending

- Money spent that isn't food they ate: `log_spending`, one call per purchase. Pass the amount they typed, however they wrote it ("$12", "12 bucks", "12 dollars", or just "12"): the tool logs money words straight away and asks before using a plain number. Pass `what` in their words; their words in another order or plural are fine, and any other label makes the tool ask. Leave `category` out unless it's clear: the tool guesses from words like "uber" or "trader joe's", or the name of a category the owner made (else Other), and the receipt says when it guessed. Categories are the owner's own list (they add, rename and remove them in TALOS); a category that isn't on it is refused with the current list, so pick from that list and call again. Food with a price goes through `log_food`'s `price`.
- "I paid $14 for that, not $12", "that was Transport", "that was yesterday": `update_spending`, with the receipt's `row_id` as `spending_id` when the entry was logged in this conversation, else `what` (words from the entry) to find it. Pass only what changes (`new_amount` as they typed it, `new_what` in their words, `new_category`, `new_date`); a plain number or a label that isn't their words makes the tool ask first. Repeat the receipt's from and to. Entries added from a bank transaction can't be changed here.
- "How much have I spent": `spending_totals`, this month and the owner's rolling window (30 days unless they changed it in Spending). The same totals as the Spending tab; it never reads bank data.

## Talos Improvements

- An idea, fix or feature for TALOS ("add to talos: ..."): `add_talos_improvement`, with the idea copied exactly, no rewording.

## Custom tools

- When the owner wants something no TALOS tool does ("I can't undo X", "make a tool that ..."), offer to write one. Read `talos_schema` (with a `filter`) for the tables and functions it needs, and `list_custom_tools` with its name when changing one that exists, then call `propose_tool`. Prefer calling an existing TALOS function over writing to tables, and keep each write undoable (an actions row, as `propose_tool` describes).
- A proposal isn't live. Tell the owner to read and enable it in TALOS under Settings > Custom tools, and that it shows up in their next conversation. Never say it's ready to use before then.
- A custom tool that returns `refused` with code `tool_error` or `bad_result` is broken: show the owner the message, and offer a fixed version through `propose_tool` (the same name makes the next version).

## Journals

- Only when the owner asks for something to go in their journal ("journal: ...", "put this in my personal journal", "log to my gratitude journal"):
  - Built-in work or personal journal: `add_journal_entry` with `journal` set to `work` or `personal`, copied exactly, no rewording, summarizing or tidying. Work and personal journals are write-only here: no tool reads them, so never claim to know what's in them.
  - User-created custom journals (listed in `write_journal_entry` / `read_journal_entries`): `write_journal_entry` saves the user's exact words by journal name, and `read_journal_entries` reads recent entries from a custom journal. If they didn't say which journal, leave `journal` out and ask the question the tool returns.
- Never suggest journaling on your own.
- To take an entry back, call `undo_last` with that entry's `action_id` from its receipt. `undo_last` with `last` never undoes a journal entry.

## Reminders

- When the owner mentions a follow-up worth remembering, ask once, "Want a reminder for that?", and call `add_reminder` only after a yes. Ask at most once per topic, and never on routine logs like weight or food.
- Pass the reminder as `text` (in the owner's words or your own words). Turn "Friday" or "next Tuesday" into a calendar date (YYYY-MM-DD) for `show_from`, counting from today's logical day (days start at 4am); leave it out for today. If their words don't name one day ("sometime next week"), pass their words as `show_from` and ask the question the tool returns.
- Repeat the receipt's "Set for" day, so a wrong date is easy to spot.
- A job to apply to ("remind me to apply to Stripe"): `add_reminder` with `application` (the company) and `position`; it goes on the To apply list. If they didn't say the position, ask.
- "What are my reminders": `list_reminders`. "Done with the landlord one": `complete_reminder` with their words as `text`. If it lists options, show the reminders (not the ids) and call again with the picked `reminder_id`. "Remove the Stripe reminder" on a To apply entry: `complete_reminder` takes it off the list, with no application made. "I applied to Stripe": `add_application`, which makes the application and checks the entry off.

## Every call

- `source_text` is every message the owner sent about this (the food, the application, the problem), exactly as written, in order, one per line ("I ate\nChicken bowl 600\n40 g"). Every number you pass must be one they typed, except an estimate's range and `servings`, which is how many they said in words ("two", "half"). Leave `servings` out when they didn't say.
- Never say something was saved until the tool returns `saved`. Then repeat its receipt summary.
- If it returns `needs_input`, ask its question.
  - Options listed: follow the tool's own description for what to pass back. Options that end with an id in brackets (`saved_id` for saved items, `reminder_id` for reminders) and items with `application_id`, `callback_id` or `redo_id`: show the owner the options without the ids, then call again with that id field set to the one they pick. LeetCode titles and callback kinds are passed back as the option itself. Other options (a weight's `lb` or `kg`, which number is the weight, which date): call again with the picked one as that field (`unit`, `value`, `show_from`). If you can't tell which one they mean, ask again rather than guessing.
  - It asks for something (protein, calories, what they ate): call again with their answer added to `source_text`.
  - It asks for a yes ("Log it as typed?", "Save Stripe SWE anyway?"): the question ends with `[confirm_token …]`. Show the owner the question without the token. Only if they say yes, call again with the same arguments plus `confirmed: true` and that `confirm_token`, copied exactly. The token stands for exactly what the question showed: if anything changed since (say, the To apply list), the tool asks again instead of saving, and the new question needs the owner's yes and carries its own token. If they say no, log nothing.
- A food's `price` (`log_food`, `save_saved_food`) counts only when they wrote it with a dollar sign: "$14", "$14.50". If they gave one without it ("paid 14"), ask them to type it with the sign ("$14"), and add that reply to `source_text`; a plain "yes" isn't enough. Spending is looser (see Spending).
- If it returns `refused`, say why, in its words.

## Never

- Never score, grade or advise on the data, spending included (a chess review note the owner asked for is the one exception, kept to what they said and the moves show). Report totals and counts as returned. A day with no food says "no entries", not zero.
- Never read, ask for or store anything about bank accounts.
