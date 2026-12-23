import { describe, expect, it } from "vitest";
import { findDuplicateOpportunities, type DuplicateCandidate } from "@/lib/recruiting/findDuplicateOpportunities";

const row = (id: string, over: Partial<DuplicateCandidate> = {}): DuplicateCandidate => ({
  kind: "reminder", id, company: "City Hospital", position: "Night Nurse", link: null, ...over,
});
const find = (organization: string, role: string, link: string, rows: DuplicateCandidate[]) =>
  findDuplicateOpportunities({ organization, role, link }, rows).map((m) => `${m.id}:${m.sameName ? "name" : ""}${m.sameLink ? "link" : ""}`);

describe("findDuplicateOpportunities", () => {
  it("matches the same organization and role, ignoring case and spacing", () => {
    expect(find("  city   HOSPITAL ", "night nurse", "", [row("a")])).toEqual(["a:name"]);
  });

  it("needs both organization and role to match by name", () => {
    expect(find("City Hospital", "Day Nurse", "", [row("a")])).toEqual([]);
    expect(find("Town Hospital", "Night Nurse", "", [row("a")])).toEqual([]);
  });

  it("matches the same link whatever the names, ignoring scheme, www, fragment and trailing slash", () => {
    const r = row("a", { company: "Other", position: "Other", link: "https://www.Jobs.example.com/apply/123/#top" });
    expect(find("City Hospital", "Night Nurse", "http://jobs.example.com/apply/123", [r])).toEqual(["a:link"]);
    expect(find("City Hospital", "Night Nurse", "jobs.example.com/apply/123/", [r])).toEqual(["a:link"]);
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

  it("blank organization or role never matches by name", () => {
    expect(find("", "", "", [row("a", { company: "", position: "" })])).toEqual([]);
  });

  it("reports both reasons when both match", () => {
    expect(find("City Hospital", "Night Nurse", "https://x.org/1", [row("a", { link: "https://x.org/1" })])).toEqual(["a:namelink"]);
  });

  it("lists applications before to-apply rows, keeping each group's order", () => {
    const rows = [row("r1"), row("a1", { kind: "application" }), row("r2"), row("a2", { kind: "application" })];
    expect(find("City Hospital", "Night Nurse", "", rows)).toEqual(["a1:name", "a2:name", "r1:name", "r2:name"]);
  });
});
