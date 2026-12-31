// Every tracker is a page of its own, and every address from before the split still lands on one.

import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { legacyHref } from "@/lib/legacyHref";
import { GROUPABLE_CARDS, type TrackerCard } from "@/lib/groupableCards";
import { resumeHref } from "@/lib/resumeTab";
import { ARCHIVABLE } from "@/lib/tabs";

vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw Object.assign(new Error("redirect"), { to });
  },
}));

/** Where a redirect page sends you, for the given query. */
async function lands(page: string, query: Record<string, string> = {}, params: Record<string, string> = {}) {
  const mod = (await import(page)) as { default: (p: { searchParams: Promise<Record<string, string>>; params: Promise<Record<string, string>> }) => unknown };
  try {
    await mod.default({ searchParams: Promise.resolve(query), params: Promise.resolve(params) });
  } catch (e) {
    return (e as { to?: string }).to ?? null;
  }
  return null;
}

describe("pages", () => {
  it("every card opens a page that exists, and the Archived list opens the same one", () => {
    for (const c of GROUPABLE_CARDS as readonly TrackerCard[]) {
      expect(() => readFileSync(`app${c.href}/page.tsx`), c.id).not.toThrow();
      if (c.tab) expect(ARCHIVABLE.find((t) => t.key === c.tab)?.href, c.id).toBeTruthy();
    }
    for (const t of ARCHIVABLE) if (t.key !== "talos") expect(() => readFileSync(`app${t.href}/page.tsx`), t.key).not.toThrow();
  });

  it("card ids are unique, and none is one of the two prefixes cards use", () => {
    const ids = GROUPABLE_CARDS.map((c) => c.id as string);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.filter((id) => id.startsWith("group:") || id.startsWith("journal:") || id.startsWith("@"))).toEqual([]);
  });

  it("the owner has the 19 trackers the split made (Work and Content are categories in Journals now, and Personal is the one Journals card), plus Resume (Documents inside it), Runs, Preparation, Contacts, Chess, GitHub, Learning, Long-Term Reminders and Recurring Reminders, less LeetCode and the three mocks (sections of Preparation now)", () => {
    expect(GROUPABLE_CARDS).toHaveLength(24);
  });

  // Personal and Journals were two cards, and Home showed both: a saved order or group names a card
  // by id, so a second journals card would be added to every Home that has Personal on.
  it("one card for journals", () => {
    expect(GROUPABLE_CARDS.filter((c) => c.icon === "book" || c.href.startsWith("/tabs/journal") || c.href.startsWith("/tabs/personal")).map((c) => c.id)).toEqual(["personal"]);
  });
});

describe("old addresses", () => {
  it("Recruiting's tabs go to their pages, keeping Watch's prefill; bare /tabs/recruiting is the overview, not a redirect", async () => {
    expect(await lands("@/app/tabs/recruiting/page")).toBeNull();
    expect(await lands("@/app/tabs/recruiting/page", { view: "saved" })).toBe("/tabs/applications?view=saved");
    expect(legacyHref("recruiting", { tab: "callbacks" })).toBe("/tabs/callbacks");
    const to = legacyHref("recruiting", { tab: "applications", add: "1", company: "Acme, Inc.", position: "SWE Intern" });
    const url = new URL(to, "http://x");
    expect(url.pathname).toBe("/tabs/applications");
    expect(Object.fromEntries(url.searchParams)).toEqual({ add: "1", company: "Acme, Inc.", position: "SWE Intern" });
  });

  it("Recruiting's Resume tab lands on the section, with Base's template; with none named, on the Resume page", () => {
    expect(legacyHref("recruiting", { tab: "resume" })).toBe("/tabs/resume");
    expect(legacyHref("recruiting", { tab: "resume", section: "nope" })).toBe("/tabs/resume");
    expect(legacyHref("recruiting", { tab: "resume", section: "bank" })).toBe("/tabs/resume/bank");
    expect(legacyHref("recruiting", { tab: "resume", section: "base", template: "a b/c" })).toBe("/tabs/resume/base?template=a+b%2Fc");
    expect(legacyHref("recruiting", { tab: "resume", template: "t1" })).toBe("/tabs/resume/base?template=t1");
    expect(legacyHref("resume", { tab: "templates" })).toBe("/tabs/resume/templates");
    expect(legacyHref("resume", { section: "files" })).toBe("/tabs/resume/files");
    expect(resumeHref("files")).toBe("/tabs/resume/files");
  });

  it("Interviews goes to each practice's page; the hub is Home", () => {
    expect(legacyHref("interviews", { tab: "leetcode" })).toBe("/tabs/leetcode");
    expect(legacyHref("interviews", { tab: "system-design" })).toBe("/tabs/sysdesign");
    expect(legacyHref("interviews", { tab: "ai-assisted" })).toBe("/tabs/aiassisted");
    expect(legacyHref("interviews", { tab: "behavioral" })).toBe("/tabs/behavioral");
    expect(legacyHref("interviews", {})).toBe("/tabs");
    expect(legacyHref("recruiting", { tab: "interviews" })).toBe("/tabs");
  });

  it("Journals goes to the journal that was picked, a custom one by id", () => {
    expect(legacyHref("journals", {})).toBe("/tabs/journals");
    expect(legacyHref("journals", { tab: "personal" })).toBe("/tabs/personal");
    expect(legacyHref("journals", { tab: "work" })).toBe("/tabs/journals?category=work");
    expect(legacyHref("journals", { tab: "content" })).toBe("/tabs/journals?category=content");
    expect(legacyHref("journals", { tab: "0d7e9c1a-1111-4222-8333-444455556666" })).toBe("/tabs/journals/0d7e9c1a-1111-4222-8333-444455556666");
  });

  it("the old pages redirect, and a redirect never points at another redirect", async () => {
    expect(await lands("@/app/tabs/recruiting/page", { tab: "callbacks" })).toBe("/tabs/callbacks");
    expect(await lands("@/app/tabs/interviews/page", { tab: "ai-assisted" })).toBe("/tabs/aiassisted");
    expect(await lands("@/app/tabs/journals/page", { tab: "work" })).toBe("/tabs/journals?category=work");
    expect(await lands("@/app/tabs/journal/page")).toBe("/tabs/journals?category=work");
    expect(await lands("@/app/tabs/content/page")).toBe("/tabs/journals?category=content");
    expect(await lands("@/app/tabs/resume/page", { tab: "bank", template: "t1" })).toBe("/tabs/resume/bank");
    expect(await lands("@/app/tabs/resume/page", { tab: "base" })).toBe("/tabs/resume/base");
    expect(await lands("@/app/tabs/resume/page", { template: "t1" })).toBe("/tabs/resume/base?template=t1");
    expect(await lands("@/app/tabs/resume/page", { open: "documents" })).toBeNull();
    expect(await lands("@/app/tabs/documents/page")).toBe("/tabs/resume?open=documents");
    expect(await lands("@/app/tabs/documents/[id]/page", {}, { id: "d1" })).toBe("/tabs/resume/documents/d1");
    expect(await lands("@/app/tabs/weight/page", { tab: "lifts" })).toBe("/tabs/lifts");
    expect(await lands("@/app/tabs/nutrition/page", { tab: "lifts" })).toBe("/tabs/lifts");
    expect(await lands("@/app/tabs/nutrition/page", { view: "meals" })).toBe("/tabs/nutrition/library?show=meals");
    expect(await lands("@/app/tabs/nutrition/page", { view: "foods" })).toBe("/tabs/nutrition/library?show=foods");
    expect(await lands("@/app/tabs/nutrition/meals/page")).toBe("/tabs/nutrition/library?show=meals");
    expect(await lands("@/app/tabs/nutrition/foods/page")).toBe("/tabs/nutrition/library?show=foods");
    expect(await lands("@/app/tabs/letters/page", { tab: "opened" })).toBe("/tabs/letters/opened");
    expect(await lands("@/app/tabs/applications/resume-bank/page")).toBe("/tabs/resume/bank");
    expect(await lands("@/app/tabs/talos/page")).toBe("/settings/talos");
    for (const to of [legacyHref("recruiting", { tab: "resume", section: "bank" }), legacyHref("recruiting", { tab: "resume", template: "t1" }), legacyHref("journals", { tab: "work" }), legacyHref("journals", { tab: "content" }), "/tabs/resume?open=documents", "/tabs/resume/documents/[id]"]) {
      expect(() => readFileSync(`app${to.split("?")[0]}/page.tsx`)).not.toThrow();
    }
  });

  it("Watch's Add link and the debrief's way back point at the pages", () => {
    expect(readFileSync("components/watch/Jobs.tsx", "utf8")).toContain("`/tabs/applications?${new URLSearchParams({ add: \"1\"");
    expect(readFileSync("app/tabs/callbacks/[id]/page.tsx", "utf8")).toContain('const LIST = "/tabs/callbacks"');
  });

  it("Talos Improvements lives in Settings > Talos", () => {
    expect(ARCHIVABLE.find((t) => t.key === "talos")?.href).toBe("/settings/talos");
    expect(readFileSync("app/settings/app/page.tsx", "utf8")).toContain('href="/settings/talos"');
  });
});

describe("server pages only call server-safe code", () => {
  // A "use client" module's functions can't be called during a server render (Next only
  // enforces this at runtime). These pages call legacyHref()/FLAGS on the server.
  const isClient = (file: string) => /^\s*["']use client["']/.test(readFileSync(file, "utf8"));
  it.each([
    ["app/tabs/journals/page.tsx", "lib/legacyHref.ts"],
    ["app/tabs/journals/page.tsx", "lib/journalScreenCategory.ts"],
    ["app/tabs/journal/page.tsx", "lib/journalCategoryHref.ts"],
    ["app/tabs/content/page.tsx", "lib/journalCategoryHref.ts"],
    ["app/tabs/recruiting/page.tsx", "lib/legacyHref.ts"],
    ["app/tabs/interviews/page.tsx", "lib/resumeTab.ts"],
    ["app/finances/layout.tsx", "lib/flags.ts"],
  ])("%s calls into %s, which isn't client-only", (page, lib) => {
    expect(isClient(page)).toBe(false);
    expect(isClient(lib)).toBe(false);
  });
});
