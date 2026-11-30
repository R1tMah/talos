---
name: talos
description: Log weight and food to TALOS and read a day's totals, through the TALOS connector. Use when the owner sends a weigh-in, something they ate (typed or a photo), asks for today's totals, or says "undo that".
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
- "Undo that": `undo_last`.

## Every call

- `source_text` is every message the owner sent about this food, exactly as written, in order, one per line ("I ate\nChicken bowl 600\n40 g"). Every number you pass must be one they typed, except an estimate's range and `servings`, which is how many they said in words ("two", "half"). Leave `servings` out when they didn't say.
- Never say something was saved until the tool returns `saved`. Then repeat its receipt summary.
- If it returns `needs_input`, ask its question.
  - Options listed: those are saved items. Show the owner the names (not the ids), then call again with `saved_id` set to the id in the option they pick. If you can't tell which one they mean, ask again rather than guessing.
  - It asks for something (protein, calories, what they ate): call again with their answer added to `source_text`.
  - It asks whether to log something as it is ("Log it as typed?"): call again with `confirmed: true` only if they say yes; if they say no, log nothing.
- A price counts only when they wrote it with a dollar sign: "$14", "$14.50". If they gave one without it ("paid 14"), ask them to type it with the sign ("$14"), and add that reply to `source_text`; a plain "yes" isn't enough.
- If it returns `refused`, say why, in its words.

## Never

- Never score, grade or advise on the data. Report totals and counts as returned. A day with no food says "no entries", not zero.
- Never read, ask for or store anything about bank accounts.
