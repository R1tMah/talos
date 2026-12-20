// 7B-04 and 07: Watch is described as one place for the outside information the user chose, in
// plain words, wherever a user reads about it (the Watch screen, How Talos works, About).

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ABOUT_TABS } from "@/lib/about";
import { HOW_TALOS_WORKS } from "@/lib/howTalosWorks";
import { WATCH_ABOUT } from "@/lib/watch/WATCH_ABOUT";

const FEED_WORDS = /\b(feeds?|stream|streams|endless|scroll|stay updated|poll(s|ing)?|cron|provider)\b/i;
// What a user reads on the Watch screen: its labels and titles, and its sentences in quotes.
const watchScreen = [...readFileSync("app/watch/page.tsx", "utf8").matchAll(/(?:label|title|aria-label)="([^"]+)"|["`]([A-Z][^"`]* [^"`]*)["`]|>\s*([A-Z][^<>{}]*)</g)]
  .map((m) => m[1] ?? m[2] ?? m[3]).join("\n");

describe("Watch wording", () => {
  const help = HOW_TALOS_WORKS.find((s) => s.id === "watch")!.body.join(" ");
  const about = ABOUT_TABS.find((t) => t.key === "watch")!.about;

  it("says Watch brings together the outside information that's relevant to you", () => {
    for (const text of [WATCH_ABOUT.what, help, about]) expect(text).toMatch(/brings together the outside information/i);
  });

  it("says turning Watch off keeps what was added", () => {
    for (const text of [WATCH_ABOUT.yours, help]) expect(text).toMatch(/off.*keeps everything you added/);
  });

  it("never calls it a feed, a stream or something to scroll, and uses no technical words", () => {
    for (const text of [WATCH_ABOUT.what, WATCH_ABOUT.yours, help, about, watchScreen]) expect(text).not.toMatch(FEED_WORDS);
  });

  it("doesn't call what you add a source on the Watch screen", () => {
    expect(watchScreen).toMatch(/Add to Watch/);
    expect(watchScreen).not.toMatch(/\bsources?\b/i);
  });
});
