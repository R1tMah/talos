// 9F-06: Contacts as one feature alongside what was already there. Home's saved arrangement gains
// the Contacts card without losing anything; nothing in contacts code sends, imports, schedules or
// calls a model (9F-05); its words have no scores, streaks or targets.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { groupCardId } from "@/lib/groupCardId";
import { SEED_MARKER } from "@/lib/seedGroups";
import { SEEDS } from "@/lib/SEEDS";
import { sectionsWith } from "@/lib/sectionsWith";
import type { TrackerGroup } from "@/lib/trackerGroup";

const ROOT = new URL("../../", import.meta.url).pathname;
const files = (dir: string): string[] =>
  readdirSync(join(ROOT, dir)).flatMap((f) => (statSync(join(ROOT, dir, f)).isDirectory() ? files(join(dir, f)) : /\.(tsx?|css)$/.test(f) ? [join(dir, f)] : []));
const contactFiles = [...files("components/contacts"), ...files("lib/contacts"), ...files("app/tabs/contacts")];

describe("Home: the Contacts card for an account arranged before it existed", () => {
  // A Recruiting group from before 9E and 9F: no Preparation, no Contacts.
  const recruiting: TrackerGroup = {
    id: "rec", name: "Recruiting", icon: "briefcase", rows: {},
    memberIds: ["applications", "callbacks", "leetcode", "sysdesign", "aiassisted", "behavioral", "documents", "resume-base", "resume-bank", "resume-templates", "resume-files"],
  };
  const saved = ["weight", groupCardId("rec"), "runs", "chess", SEED_MARKER];

  it("shows Contacts and Preparation as cards of their own, after everything saved, which keeps its order", () => {
    const { main } = sectionsWith(saved, [recruiting]);
    const kept = saved.filter((id) => id !== SEED_MARKER && main.includes(id));
    expect(kept).toEqual(["weight", groupCardId("rec"), "runs", "chess"]);
    expect(main.slice(0, kept.length)).toEqual(kept);
    expect(main).toContain("contacts");
    expect(main).toContain("prep");
    expect(main.indexOf("prep")).toBeLessThan(main.indexOf("contacts"));
  });

  it("a new account's Recruiting group has both, Preparation with the interview cards and Contacts with the documents", () => {
    const m = SEEDS.find((g) => g.name === "Recruiting")!.members;
    expect(m.indexOf("prep")).toBe(m.indexOf("callbacks") + 1);
    expect(m.indexOf("contacts")).toBe(m.indexOf("documents") - 1);
  });
});

describe("9F-05: manual entry only", () => {
  it("contacts code makes no network call of its own, schedules nothing and calls no model", () => {
    expect(contactFiles.length).toBeGreaterThan(20);
    const hits = contactFiles.filter((f) => /\bfetch\(|\/api\/|setInterval|setTimeout|navigator\.(share|clipboard|sendBeacon)|mailto:|sms:|\banthropic\b|\bopenai\b/i.test(readFileSync(join(ROOT, f), "utf8")));
    expect(hits).toEqual([]);
  });

  it("no scores, streaks, targets or cheering in the screens' words", () => {
    const ui = contactFiles.filter((f) => f.startsWith("components/") && f.endsWith(".tsx"));
    const hits = ui.filter((f) => /\b(streaks?|scores?|goals?|great job|keep it up|well done|awesome)\b|(?<!(\.|\{\s*|\w))targets?\b(?!=)/i.test(readFileSync(join(ROOT, f), "utf8")));
    expect(hits).toEqual([]);
  });
});
