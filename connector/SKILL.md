---
name: talos
description: Log weight, food, job applications, callbacks and LeetCode to TALOS, read a day's totals or an interview-day sheet, through the TALOS connector. Use when the owner sends a weigh-in, something they ate (typed or a photo), an application, OA, interview or LeetCode problem, asks for today's totals or what TALOS has on an upcoming interview, or says "undo that".
---

# TALOS

The tools enforce the rules; this is how to use them well.

## Picking the tool

- A bare number in a plausible weight range (about 90 to 400), with nothing else, is a weigh-in: `log_weight`. If it could also be protein or calories, ask which.
- "Chicken bowl 600" is food with 600 calories the owner stated: `log_food` with `name` and `calories`.
- If the food's name is one of the owner's saved meals or foods, pass it as `saved_name` instead of estimating. Its saved numbers are used.
- A photo of food means an estimate. Give a low-to-high range for calories and for protein, say it is an estimate, and wait for a yes. Then call `log_food` with the four range ends and `confirmed: true`.
- Restaurant or takeout with no numbers: estimate on the high side, say it is an estimate, show the range, and wait for a yes the same way.
- A price is passed only when the owner typed it (`price`).
- "How am I doing today", "today's totals": `today_totals`.
- "Undo that": `undo_last`, with `which` set to the `action_id` from the receipt of the write they mean. Use `last` only when there's no such receipt in the conversation. A `refused` with code `no_change` wrote nothing, so there's nothing of it to undo.

## Recruiting and LeetCode

- "Applied to X" (already sent): `add_application`. "Apply to X" (not yet) is a to-apply reminder, not an application.
- "X rejected me", "X moved me to the OA": `update_application_status`. The OA, interview or recruiter call itself is `log_callback`.
- `log_callback`: pass the score, outcome and debrief exactly as the owner wrote them. Never reword, shorten or soften a debrief.
- `log_leetcode`: the problem as they named it, and `time_text` as written ("25 minutes"). Set `redo` only when they ask to redo it.
- Redo queue: `list_redo_queue` to read it, `add_to_redo_queue` for a problem already logged, `clear_redo_item` to take one off.
- Dates: pass a day only when the owner named one, as YYYY-MM-DD by the 4am day. The receipt names the day; if it's not the day they meant, say so and offer to undo.
- Options with an id (`application_id`, `callback_id`, `redo_id`): show the owner the names and dates, not the ids, then call again with the id of the one they pick.

## Interview day

- "I've got Stripe tomorrow": `interview_day_sheet` with the company (or none, for the next upcoming interview). Show what it returns; "none saved" means TALOS has nothing for that part.
- You may talk through prep from the sheet if the owner asks. What you say isn't saved, and it's never a prediction, odds, or a grade of a past round.
- A debrief or prep note the owner writes for a callback: `add_callback_note`, with their exact words. Only after they ask to save it.

## Every call

- `source_text` is every message the owner sent about this (the food, the application, the problem), exactly as written, in order, one per line ("I ate\nChicken bowl 600\n40 g"). Every number you pass must be one they typed, except an estimate's range and `servings`, which is how many they said in words ("two", "half"). Leave `servings` out when they didn't say.
- Never say something was saved until the tool returns `saved`. Then repeat its receipt summary.
- If it returns `needs_input`, ask its question.
  - Options listed: follow the tool's own description for what to pass back (food's options carry a `saved_id`; applications, callbacks and redo items carry `application_id`, `callback_id` or `redo_id`; LeetCode titles and callback kinds are passed back as the option itself). Show the owner the names, not the ids. If you can't tell which one they mean, ask again rather than guessing.
  - It asks for something (protein, calories, what they ate): call again with their answer added to `source_text`.
  - It asks whether to log something as it is ("Log it as typed?"): call again with `confirmed: true` only if they say yes; if they say no, log nothing.
- A price counts only when they wrote it with a dollar sign: "$14", "$14.50". If they gave one without it ("paid 14"), ask them to type it with the sign ("$14"), and add that reply to `source_text`; a plain "yes" isn't enough.
- If it returns `refused`, say why, in its words.

## Never

- Never score, grade or advise on the data. Report totals and counts as returned. A day with no food says "no entries", not zero.
- Never read, ask for or store anything about bank accounts.
