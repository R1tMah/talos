import { describe, expect, it } from "vitest";
import { foldForSearch } from "../../lib/foldForSearch";
import { searchTrackerSections } from "../../lib/searchTrackerSections";
import type { PickerSection } from "../../lib/trackerPickerSections";

const t = (id: string, title: string, from: string | null = null) => ({ id, title, from });
const sections: PickerSection[] = [
  { key: "group:a", label: "In this group", name: "Kitchen", own: true, trackers: [t("nutrition", "Food log"), t("meals", "Saved meals")] },
  { key: "group:b", label: "In Fitness", name: "Fitness", trackers: [t("weight", "Weight", "Fitness"), t("lifts", "Lifts", "Fitness")] },
  { key: "group:c", label: "In Café Club", name: "Café Club", trackers: [t("chess", "Chess", "Café Club")] },
  { key: "main", label: "On your dashboard", trackers: [t("blog", "Blogging"), t("leetcode", "LeetCode"), t("letters", "Sealed letters")] },
  { key: "once", label: "Once in a while", trackers: [t("learning", "Learning")] },
];
const search = (q: string) => searchTrackerSections(sections, q);
const ids = (q: string) => search(q)?.map((s) => [s.section.key, s.trackers.map((h) => h.tracker.id)]);

describe("the group sheet's tracker search", () => {
  it("is off while nothing but spaces and punctuation is typed", () => {
    expect(search("")).toBeNull();
    expect(search("  -  ")).toBeNull();
  });

  it("finds a tracker by its title wherever it is, and marks the match", () => {
    expect(ids("weight")).toEqual([["group:b", ["weight"]]]);
    expect(search("weight")![0].trackers[0].marks).toEqual([[0, 6]]);
    // A section that only holds the match isn't itself marked.
    expect(search("weight")![0].marks).toEqual([]);
  });

  it("finds everything in a group by the group's name, marking it in the label", () => {
    expect(ids("fitness")).toEqual([["group:b", ["weight", "lifts"]]]);
    expect(search("fit")![0].marks).toEqual([[3, 6]]);
    // The group being edited is "In this group", still found by its name.
    expect(ids("kitchen")).toEqual([["group:a", ["nutrition", "meals"]]]);
    expect(search("kitchen")![0].marks).toEqual([]);
  });

  it("ignores case, accents, extra spaces and punctuation", () => {
    expect(ids("CAFE")).toEqual([["group:c", ["chess"]]]);
    expect(search("cafe")![0].marks).toEqual([[3, 7]]);
    expect(ids("  food   LOG ")).toEqual([["group:a", ["nutrition"]]]);
    expect(ids("food-log")).toEqual(ids("food log"));
    expect(search("café")).toEqual(search("cafe"));
  });

  it("puts matches at the start of a word before matches inside one", () => {
    // "log" starts a word of "Food log" but is inside "Blogging": the dashboard's match comes second.
    expect(ids("log")).toEqual([["group:a", ["nutrition"]], ["main", ["blog"]]]);
    expect(search("log")!.map((s) => s.trackers[0].rank)).toEqual([0, 2]);
    // Within a section too, where "Blogging" comes first unsearched.
    expect(ids("l")!.find(([key]) => key === "main")).toEqual(["main", ["leetcode", "letters", "blog"]]);
  });

  it("treats a capital inside a word as a word start, and finds aliases from the table", () => {
    expect(search("code")![0].trackers[0]).toMatchObject({ tracker: { id: "leetcode" }, rank: 0, marks: [[4, 8]] });
    expect(ids("lc")).toEqual([["main", ["leetcode"]]]);
    expect(search("lc")![0].trackers[0]).toMatchObject({ rank: 1, marks: [] });
    expect(ids("leet")).toEqual([["main", ["leetcode"]]]);
    expect(ids("gym")).toEqual([["group:b", ["lifts"]]]);
  });

  it("needs every word typed, each matching the title, the section or an alias", () => {
    expect(ids("fitness weight")).toEqual([["group:b", ["weight"]]]);
    expect(ids("food chess")).toEqual([]);
  });

  it("finds nothing for nonsense", () => {
    expect(search("zzqx")).toEqual([]);
  });
});

describe("folding text for search", () => {
  it("keeps where each folded character came from", () => {
    const f = foldForSearch("Files & prompt");
    expect(f.text).toBe("files prompt");
    expect([...f.starts]).toEqual([0, 6]);
    expect(f.from[6]).toEqual([8, 9]);
  });
});
