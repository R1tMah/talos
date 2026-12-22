import { describe, expect, it } from "vitest";
import { applySeasonJournalPick } from "@/lib/applySeasonJournalPick";
import type { SeasonJournalPick } from "@/lib/SeasonJournalPick";

describe("applySeasonJournalPick", () => {
  const personal: SeasonJournalPick = { seasonId: "summer", kind: "personal", journalId: null };
  const custom: SeasonJournalPick = { seasonId: "summer", kind: "custom", journalId: "a" };
  const otherCustom = { ...custom, journalId: "b" };
  const otherSeason = { ...personal, seasonId: "winter" };

  it("adds a selection once and preserves other journals and seasons when removing it", () => {
    const picks = [personal, otherCustom, otherSeason];

    expect(applySeasonJournalPick(picks, custom, true)).toEqual([...picks, custom]);
    expect(applySeasonJournalPick([...picks, custom], custom, true)).toEqual([...picks, custom]);
    expect(applySeasonJournalPick([...picks, custom], custom, false)).toEqual(picks);
    expect(applySeasonJournalPick(picks, personal, false)).toEqual([otherCustom, otherSeason]);
  });
});
