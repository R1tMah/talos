// Watch's card order: the owner's routine (lib/watch/schedule.ts) for the owner, the order cards
// were added in for anyone else, with no block of the day.
import { describe, expect, it } from "vitest";
import { orderByTime } from "@/lib/watch/schedule";
import { watchOrder } from "@/lib/watch/watchOrder";

const card = (title: string, position: number, createdAt = "2026-12-01T00:00:00Z") => ({ title, position, createdAt });
// Monday 8:30, the owner's "Commute in" block: Green Line B, then Morning Brew, lead.
const commute = new Date(2026, 11, 14, 8, 30);
const cards = [card("Weather", 0), card("Morning Brew", 1), card("Green Line B", 2), card("Trail Blazers", 3)];

describe("Watch: card order", () => {
  it("the owner's is the routine's, exactly as before, with its block", () => {
    const { cards: out, block } = watchOrder(cards, commute, true);
    expect(out).toEqual(orderByTime(cards, commute));
    expect(out.map((c) => c.title)).toEqual(["Green Line B", "Morning Brew", "Weather", "Trail Blazers"]);
    expect(block).toEqual({ name: "Commute in", until: "09:30" });
  });

  it("anyone else's is the order they added cards in, with no block", () => {
    const { cards: out, block } = watchOrder(cards, commute, false);
    expect(out.map((c) => c.title)).toEqual(["Weather", "Morning Brew", "Green Line B", "Trail Blazers"]);
    expect(block).toBeNull();
  });

  it("anyone else's breaks a position tie by when the card was added", () => {
    const tied = [card("Later", 1, "2026-12-02T00:00:00Z"), card("Earlier", 1, "2026-12-01T00:00:00Z"), card("First", 0)];
    expect(watchOrder(tied, commute, false).cards.map((c) => c.title)).toEqual(["First", "Earlier", "Later"]);
  });
});
