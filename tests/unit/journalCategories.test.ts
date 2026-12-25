// Journals is one screen with category chips: each chip opens a page that lists that category,
// with that chip pressed, and Work and Content are only ever the owner's.

import { readFileSync } from "node:fs";
import { isValidElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { journalCategories } from "@/lib/journalCategories";
import { journalCategoryHref } from "@/lib/journalCategoryHref";
import { journalEntryCategoryKey } from "@/lib/journalEntryCategoryKey";
import { journalScreenCategory } from "@/lib/journalScreenCategory";

vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw Object.assign(new Error("redirect"), { to });
  },
}));

const journals = [{ id: "j1", name: "Dreams", icon: "star" }, { id: "j2", name: "Gratitude", icon: null }];

/** The `journal` prop the Journals page hands its screen for this query. */
async function journalsPageShows(query: Record<string, string>) {
  const page = (await import("@/app/tabs/journals/page")).default;
  const element = await page({ searchParams: Promise.resolve(query) });
  if (!isValidElement<{ journal: unknown }>(element)) throw new Error("no screen");
  return element.props.journal;
}

describe("category chips", () => {
  it("the owner gets Uncategorized, Personal, Work, Content, then each custom journal with its icon", () => {
    expect(journalCategories(true, journals).map((c) => [c.key, c.label, c.icon])).toEqual([
      ["uncategorized", "Uncategorized", "list"],
      ["personal", "Personal", "book"],
      ["journal", "Work", "briefcase"],
      ["content", "Content", "sparkles"],
      ["j1", "Dreams", "star"],
      ["j2", "Gratitude", "book"],
    ]);
  });

  it("everyone else never sees Work or Content", () => {
    expect(journalCategories(false, journals).map((c) => c.key)).toEqual(["uncategorized", "personal", "j1", "j2"]);
    expect(journalCategories(false, null).map((c) => c.key)).toEqual(["uncategorized", "personal"]);
  });

  it("every chip opens a page that exists", () => {
    for (const c of [{ href: journalCategoryHref("all") }, ...journalCategories(true, journals)]) {
      const path = new URL(c.href, "http://x").pathname.replace(/\/j\d$/, "/[id]");
      expect(() => readFileSync(`app${path}/page.tsx`), c.href).not.toThrow();
    }
  });

  it("a chip on the Journals page lists that category, with the same chip pressed", async () => {
    for (const key of ["all", "uncategorized", "journal", "content"]) {
      const url = new URL(journalCategoryHref(key), "http://x");
      expect(url.pathname, key).toBe("/tabs/journals");
      expect(await journalsPageShows(Object.fromEntries(url.searchParams)), key).toBe(key);
    }
    expect(journalCategoryHref("personal")).toBe("/tabs/personal");
    expect(journalCategoryHref("j1")).toBe("/tabs/journals/j1");
  });

  it("an unknown category is every entry", async () => {
    expect(journalScreenCategory("nope")).toBe("all");
    expect(journalScreenCategory(["work"])).toBe("all");
    expect(await journalsPageShows({ category: "personal" })).toBe("all");
  });

  it("an entry's tag is its custom journal, or its built-in kind", () => {
    expect(journalEntryCategoryKey({ journal_id: "j1", kind: "custom" })).toBe("j1");
    expect(journalEntryCategoryKey({ journal_id: null, kind: "journal" })).toBe("journal");
    const byKey = new Map(journalCategories(true, journals).map((c) => [c.key, c.label]));
    expect(byKey.get(journalEntryCategoryKey({ journal_id: null, kind: "content" }))).toBe("Content");
  });
});

describe("Work and Content's old pages", () => {
  async function lands(page: string) {
    const mod = (await import(page)) as { default: () => unknown };
    try {
      mod.default();
    } catch (e) {
      return (e as { to?: string }).to ?? null;
    }
    return null;
  }

  it("land in Journals with that chip pressed", async () => {
    expect(await lands("@/app/tabs/journal/page")).toBe("/tabs/journals?category=work");
    expect(await lands("@/app/tabs/content/page")).toBe("/tabs/journals?category=content");
    expect(await journalsPageShows({ category: "work" })).toBe("journal");
    expect(await journalsPageShows({ category: "content" })).toBe("content");
  });
});
