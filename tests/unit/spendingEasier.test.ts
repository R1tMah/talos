// The connector's looser spending checks: how an amount was written (amountIn), whether a label
// is the owner's words (wordsIn), and the category guess (guessSpendCategory).

import { describe, expect, it } from "vitest";
import { amountIn } from "@/lib/connector/amountIn";
import { guessSpendCategory } from "@/lib/connector/guessSpendCategory";
import { wordsIn } from "@/lib/connector/wordsIn";

describe("amountIn", () => {
  it.each([
    [12, "$12 lunch"],
    [12, "lunch 12 bucks"],
    [12, "lunch 12 buck"],
    [12, "12 dollars for lunch"],
    [12, "lunch 12$"],
    [12, "lunch USD 12"],
    [12, "lunch 12 usd"],
    [14.5, "lunch 14.50 dollars"],
    [1250, "laptop 1,250 dollars"],
  ])("%s in %j is money", (n, text) => expect(amountIn(n, text)).toBe("money"));

  it.each([
    [12, "spent 12 on lunch"],
    [14.5, "lunch was 14.50"],
    [14.5, "lunch was 14.5"],
    [12, "lunch 12.00"],
    [1250, "laptop 1,250"],
  ])("%s in %j is a bare number", (n, text) => expect(amountIn(n, text)).toBe("bare"));

  it.each([
    [12, "lunch $13"],
    [1.2, "laptop $1.2k"],
    [12, "on 12/3"],
    [3, "at 3:30"],
    [600, "600cal bowl"],
    [200, "laptop 1,200"],
    [5, "refund -5"],
    [0, "$0"],
  ])("%s in %j isn't an amount the owner wrote", (n, text) => expect(amountIn(n, text)).toBeNull());
});

describe("wordsIn", () => {
  it("the owner's phrase is exact, in their spelling", () => {
    expect(wordsIn("chipotle BOWL", "$12 Chipotle bowl")).toEqual({ match: "exact", text: "Chipotle bowl" });
  });

  it("their words in another order, plural or with 's, are words, kept as given", () => {
    expect(wordsIn("bowl chipotle", "$12 chipotle bowl")).toEqual({ match: "words", text: "bowl chipotle" });
    expect(wordsIn("Chipotle bowls", "$12 chipotle bowl")).toEqual({ match: "words", text: "Chipotle bowls" });
    expect(wordsIn("Trader Joe groceries", "trader joe's grocery run $40")).toMatchObject({ match: "words" });
    expect(wordsIn("fries", "$4 fry")).toMatchObject({ match: "words" });
  });

  it("a word the owner didn't use makes it other", () => {
    expect(wordsIn("Chipotle lunch", "$12 chipotle bowl")).toEqual({ match: "other", text: "Chipotle lunch" });
    expect(wordsIn("taxi", "uber was a cab")).toMatchObject({ match: "other" });
    expect(wordsIn("  ", "anything")).toMatchObject({ match: "other" });
  });
});

describe("guessSpendCategory", () => {
  it.each([
    ["uber home", "Transport"],
    ["Uber Eats", "Food & drink"],
    ["trader joe's", "Groceries"],
    ["Trader Joe’s run", "Groceries"],
    ["chipotle bowl", "Food & drink"],
    ["CVS", "Health"],
    ["textbook", "School"],
    ["movie tickets", "Entertainment"],
    ["amazon order", "Shopping"],
  ])("%j is %s", (what, category) => expect(guessSpendCategory(what, what)).toBe(category));

  it("looks at what was bought first, then the rest of the message", () => {
    expect(guessSpendCategory("thing", "picked up a thing at cvs")).toBe("Health");
    expect(guessSpendCategory("coffee", "coffee before the train")).toBe("Food & drink");
  });

  it("is null when no word is sure, and doesn't match inside other words", () => {
    expect(guessSpendCategory("sandwich", "$12 sandwich")).toBeNull();
    expect(guessSpendCategory("gasket", "gasket $5")).toBeNull();
    expect(guessSpendCategory("cabinet", "cabinet $80")).toBeNull();
  });
});
