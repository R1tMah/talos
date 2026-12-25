import { describe, expect, it } from "vitest";
import type { DuplicateCandidate } from "@/lib/capture/DuplicateCandidate";
import { findCaptureDuplicates } from "@/lib/capture/findCaptureDuplicates";

const row = (id: string, over: Partial<DuplicateCandidate> = {}): DuplicateCandidate => ({
  kind: "reminder", id, company: "City Hospital", position: "Night Nurse", link: null, ...over,
});
const find = (employer: string, role: string, url: string, rows: DuplicateCandidate[]) =>
  findCaptureDuplicates({ employer, role, url }, rows).map((m) => `${m.id}:${m.strength}:${m.sameName ? "name" : ""}${m.sameLink ? "link" : ""}`);

describe("findCaptureDuplicates", () => {
  it("the same employer and role is a possible match, ignoring case, spacing and width", () => {
    expect(find("  city   HOSPITAL ", "night nurse", "", [row("a")])).toEqual(["a:possible:name"]);
    expect(find("Ｃｉｔｙ Hospital", "Night Nurse", "", [row("a")])).toEqual(["a:possible:name"]);
  });

  it("needs both employer and role to match by name", () => {
    expect(find("City Hospital", "Day Nurse", "", [row("a")])).toEqual([]);
    expect(find("Town Hospital", "Night Nurse", "", [row("a")])).toEqual([]);
  });

  it("the same link is an exact match whatever the names, ignoring scheme, www, fragment and trailing slash", () => {
    const r = row("a", { company: "Other", position: "Other", link: "https://www.Jobs.example.com/apply/123/#top" });
    expect(find("City Hospital", "Night Nurse", "http://jobs.example.com/apply/123", [r])).toEqual(["a:exact:link"]);
    expect(find("City Hospital", "Night Nurse", "jobs.example.com/apply/123/", [r])).toEqual(["a:exact:link"]);
  });

  it("keeps the query and the path's case: they tell postings apart", () => {
    const r = row("a", { company: "Other", position: "Other", link: "https://jobs.example.com/view?id=AB1" });
    expect(find("x", "y", "https://jobs.example.com/view?id=AB2", [r])).toEqual([]);
    expect(find("x", "y", "https://jobs.example.com/view?id=ab1", [r])).toEqual([]);
  });

  it("an empty link never matches a row with no link", () => {
    expect(find("x", "y", "", [row("a", { company: "z" })])).toEqual([]);
    expect(find("x", "y", "   ", [row("a", { company: "z", link: "" })])).toEqual([]);
  });

  it("blank employer or role never matches by name", () => {
    expect(find("", "", "", [row("a", { company: "", position: "" })])).toEqual([]);
  });

  it("both at once is exact", () => {
    expect(find("City Hospital", "Night Nurse", "https://x.org/1", [row("a", { link: "https://x.org/1" })])).toEqual(["a:exact:namelink"]);
  });

  it("lists exact matches first, then applications before to-apply rows, keeping the order given", () => {
    const rows = [
      row("r1"), row("a1", { kind: "application" }), row("r2"), row("a2", { kind: "application" }),
      row("rl", { company: "Other", link: "https://x.org/1" }),
    ];
    expect(find("City Hospital", "Night Nurse", "https://x.org/1", rows).map((s) => s.split(":")[0])).toEqual(["rl", "a1", "a2", "r1", "r2"]);
  });
});
