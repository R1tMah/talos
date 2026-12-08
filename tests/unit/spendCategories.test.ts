// Spending categories as the owner's own list: what pickers offer, how stored ones show and
// total, how chat, EOD and the connector's guess match against it, and the bank mapping by key.

import { describe, expect, it } from "vitest";
import { draftFromAnswers, type Extraction } from "@/lib/agent/eod";
import { MODEL_TOOLS, TOOLS } from "@/lib/agent/tools";
import { withOwnerLists } from "@/lib/agent/withOwnerLists";
import { guessSpendCategory } from "@/lib/connector/guessSpendCategory";
import {
  DEFAULT_CATEGORY_ROWS, categoryFor, liveCategories, liveCategory, monthSummary, shownCategory, spendCategoryFor, type Spend, type SpendCategoryRow,
} from "@/lib/spending";
import { ctxFor, fakeDb } from "../helpers/fakeDb";

const row = (name: string, over: Partial<SpendCategoryRow> = {}): SpendCategoryRow => ({ id: name, name, key: null, removed: false, ...over });
/** The starting list with Food & drink renamed, Groceries removed, and two of the owner's own (one removed). */
const LIST: SpendCategoryRow[] = [
  ...DEFAULT_CATEGORY_ROWS.map((c) => (c.key === "food" ? { ...c, name: "Eating out" } : c.key === "groceries" ? { ...c, removed: true } : c)),
  row("Coffee"),
  row("Old stuff", { removed: true }),
];

describe("the list", () => {
  it("pickers offer the live ones, in order", () => {
    expect(liveCategories(LIST)).toEqual(["Eating out", "Transport", "Shopping", "Entertainment", "School", "Health", "Other", "Coffee"]);
  });

  it("a starting category is found by key after a rename, and is Other once removed", () => {
    expect(categoryFor(LIST, "food")).toBe("Eating out");
    expect(categoryFor(LIST, "groceries")).toBe("Other");
  });

  it("a stored category keeps showing when removed; one the list lacks shows as Other", () => {
    expect(shownCategory(LIST, "Old stuff")).toBe("Old stuff");
    expect(shownCategory(LIST, "Groceries")).toBe("Groceries");
    expect(shownCategory(LIST, "Food & drink")).toBe("Other");
  });

  it("a named category matches a live one ignoring case and spaces; removed and unknown ones don't", () => {
    expect(liveCategory(LIST, "  coffee ")).toBe("Coffee");
    expect(liveCategory(LIST, "Old stuff")).toBeNull();
    expect(liveCategory(LIST, "Snacks")).toBeNull();
    expect(liveCategory(LIST, 7)).toBeNull();
  });

  it("bank categories map by key, so they follow a rename", () => {
    expect(spendCategoryFor("Food and drink", LIST)).toBe("Eating out");
    expect(spendCategoryFor("Groceries", LIST)).toBe("Other");
    expect(spendCategoryFor("Travel", LIST)).toBe("Transport");
  });
});

describe("the summary", () => {
  const spend = (category: string, amount: number): Spend => ({ id: category, date: "2026-11-02", time: "12:00", amount, what: category, category, note: null });

  it("equal amounts follow the owner's order; categories not in it go last", () => {
    const rows = [spend("Health", 10), spend("Zed", 10), spend("Coffee", 10), spend("Transport", 10)];
    const order = ["Coffee", "Transport", "Health"];
    expect(monthSummary(rows, "2026-11", "2026-11-30", "", order).categories.map((c) => c.category)).toEqual(["Coffee", "Transport", "Health", "Zed"]);
  });

  it("entries under a removed category still total under it", () => {
    const rows = [spend("Old stuff", 5), spend("Old stuff", 7), spend("Coffee", 3)];
    expect(monthSummary(rows, "2026-11", "2026-11-30", "", LIST.map((c) => c.name)).categories).toMatchObject([
      { category: "Old stuff", amount: 12 },
      { category: "Coffee", amount: 3 },
    ]);
  });
});

describe("guessSpendCategory with the owner's list", () => {
  it("one the owner made wins when its name is in the words, as whole words", () => {
    expect(guessSpendCategory("coffee", "coffee $4", LIST)).toBe("Coffee");
    expect(guessSpendCategory("coffeehouse mug", "coffeehouse mug $4", LIST)).toBeNull();
  });

  it("the longer of two of the owner's names wins", () => {
    expect(guessSpendCategory("coffee beans", "coffee beans $12", [...LIST, row("Coffee beans")])).toBe("Coffee beans");
  });

  it("a starting category's words give its current name; a removed one is never guessed", () => {
    expect(guessSpendCategory("lunch", "lunch $12", LIST)).toBe("Eating out");
    expect(guessSpendCategory("trader joe's", "trader joe's $40", LIST)).toBeNull();
    expect(guessSpendCategory("old stuff", "old stuff $3", LIST)).toBeNull();
  });
});

describe("chat", () => {
  it("log_spending's enum is the owner's live list, and nothing else changes", () => {
    const tools = withOwnerLists(MODEL_TOOLS, { spendCategories: LIST });
    const log = tools.find((t) => t.name === "log_spending")!;
    expect((log.input_schema.properties as Record<string, { enum?: string[] }>).category.enum).toEqual(liveCategories(LIST));
    expect(tools.filter((t) => t.name !== "log_spending")).toEqual(MODEL_TOOLS.filter((t) => t.name !== "log_spending"));
    // The shared definition isn't changed in place.
    const shared = MODEL_TOOLS.find((t) => t.name === "log_spending")!;
    expect((shared.input_schema.properties as Record<string, { enum?: string[] }>).category.enum).toContain("Food & drink");
  });

  it("log_spending keeps one of the owner's categories, by its stored name; an unknown or removed one is Other", async () => {
    const check = (category: string) => {
      const text = "latte $5";
      return TOOLS.log_spending.check!({ amount: 5, what: "latte", category, days_ago: null, confidence: 0.9 }, ctxFor(text, fakeDb().db, { spendCategories: LIST }));
    };
    expect(await check("coffee")).toMatchObject({ status: "ready", resolved: { category: "Coffee" } });
    expect(await check("Old stuff")).toMatchObject({ status: "ready", resolved: { category: "Other" } });
    expect(await check("Snacks")).toMatchObject({ status: "ready", resolved: { category: "Other" } });
  });
});

describe("EOD", () => {
  const none: Extraction = { work_journal: null, personal_journal: null, content_idea: null, talos_idea: null, spending: [] };

  it("a purchase keeps a category it was offered; one it wasn't is Other", () => {
    const ex: Extraction = {
      ...none,
      categories: ["Coffee", "Other"],
      spending: [{ amount: 5, what: "latte", category: "Coffee" }, { amount: 12, what: "sandwich", category: "Food & drink" }],
    };
    expect(draftFromAnswers([{ target: "spending", text: "$5 latte, $12 sandwich" }], ex).spending).toEqual([
      { amount: 5, what: "latte", category: "Coffee" },
      { amount: 12, what: "sandwich", category: "Other" },
    ]);
  });
});
