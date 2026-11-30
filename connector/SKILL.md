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

- Pass the owner's exact words as `source_text`. Every number you pass, apart from an estimate's range, must be one they typed. When you call again after a question the tool asked, `source_text` is their first message, a new line, then their answer ("Chicken bowl 600\n40 g").
- Never say something was saved until the tool returns `saved`. Then repeat its receipt summary.
- If it returns `needs_input`, ask its question. If it lists options, call again with `saved_name` set to the chosen option exactly; if it asked "log it anyway?" and they say yes, call again with `confirmed: true`.
- If it returns `refused`, say why, in its words.

## Never

- Never score, grade or advise on the data. Report totals and counts as returned. A day with no food says "no entries", not zero.
- Never read, ask for or store anything about bank accounts.
