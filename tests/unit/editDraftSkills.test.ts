// The builder's skill lines are editable per resume: add a line (from the bank or a new
// category), rename a category, reorder, remove. lib/editDraftSkills is the pure half;
// components/resume/DraftSkills is rendered to markup to pin what the owner can reach.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Draft } from "@/lib/resumeBuilder";
import type { Bank } from "@/lib/resumeBankData";

vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({}) }));

const { editDraftSkills } = await import("@/lib/editDraftSkills");
const { DraftSkills } = await import("@/components/resume/DraftSkills");

const line = (key: string, category: string, body: string, bankId: string | null = null) => ({
  key, category, body, bankId, origin: bankId ? { category, body, bankId } : null,
});
const draft = (skills: Draft["skills"]): Draft => ({ v: 1, templateId: "t", entries: [], skills, updatedAt: "2026-12-10T00:00:00Z" });
const d0 = draft([line("a", "Languages", "Go, Python", "l0"), line("b", "Tools", "Docker", "l1")]);

describe("editDraftSkills", () => {
  it("adds a new category at the end, with no origin so it reads as added", () => {
    const d = editDraftSkills(d0, { op: "add", category: "Cloud", body: "AWS, GCP", bankId: null });
    expect(d.skills.map((l) => l.category)).toEqual(["Languages", "Tools", "Cloud"]);
    expect(d.skills[2]).toMatchObject({ body: "AWS, GCP", bankId: null, origin: null });
    expect(d.skills[2].key).not.toBe("");
  });

  it("renames a category and edits the list without touching other lines", () => {
    let d = editDraftSkills(d0, { op: "set", key: "a", category: "Programming Languages" });
    d = editDraftSkills(d, { op: "set", key: "a", body: "Go, Python, Rust" });
    expect(d.skills[0]).toMatchObject({ category: "Programming Languages", body: "Go, Python, Rust", origin: { category: "Languages" } });
    expect(d.skills[1]).toBe(d0.skills[1]);
  });

  it("moves a line up and down, and ignores a move past either end", () => {
    const down = editDraftSkills(d0, { op: "move", key: "a", dir: 1 });
    expect(down.skills.map((l) => l.key)).toEqual(["b", "a"]);
    expect(editDraftSkills(down, { op: "move", key: "a", dir: -1 }).skills.map((l) => l.key)).toEqual(["a", "b"]);
    expect(editDraftSkills(d0, { op: "move", key: "a", dir: -1 })).toBe(d0);
    expect(editDraftSkills(d0, { op: "move", key: "b", dir: 1 })).toBe(d0);
  });

  it("removes one line from this resume", () => {
    expect(editDraftSkills(d0, { op: "remove", key: "a" }).skills.map((l) => l.key)).toEqual(["b"]);
  });

  it("leaves the draft alone for a key it doesn't have, and never mutates the input", () => {
    const before = JSON.stringify(d0);
    expect(editDraftSkills(d0, { op: "remove", key: "zz" })).toBe(d0);
    editDraftSkills(d0, { op: "move", key: "a", dir: 1 });
    editDraftSkills(d0, { op: "set", key: "a", body: "x" });
    expect(JSON.stringify(d0)).toBe(before);
  });
});

describe("DraftSkills", () => {
  const bank = { skillLines: [{ id: "l0", category: "Languages", body: "Go, Python", tags: [] }], templates: [] } as unknown as Bank;
  const render = (d: Draft, hasSection = true) =>
    renderToStaticMarkup(createElement(DraftSkills, { draft: d, bank, tag: null, change: () => {}, hasSection }));

  it("shows Add from bank and New category even when the resume has no skill lines", () => {
    const html = render(draft([]));
    expect(html).toContain("No skill lines on this resume.");
    expect(html).toContain("Add from bank");
    expect(html).toContain("New category");
  });

  it("gives every line an editable category, reordering and removal", () => {
    const html = render(d0);
    expect(html.match(/aria-label="Skill category"/g)).toHaveLength(2);
    expect(html).toContain('aria-label="Remove Tools line from this resume"');
    expect(html).toContain('aria-label="Move Languages down"');
  });

  it("offers Save to bank only for a line the bank doesn't hold", () => {
    expect(render(draft([line("a", "Languages", "Go, Python", "l0")]))).not.toContain("Save to bank");
    expect(render(draft([line("c", "Cloud", "AWS")]))).toContain("Save to bank");
  });

  it("stays hidden when the template has no skills section and the resume has no lines", () => {
    expect(render(draft([]), false)).toBe("");
  });
});
