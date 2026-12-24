// @vitest-environment happy-dom
// 9D-03: keeping a draft as a base is one of two explicit choices, each confirmed first.
// Update <base> rewrites that base in place; Save as a new base copies the template and sets only
// the copy's base. The exact database calls of each, from the screen.
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { draftFromBase, type Draft } from "@/lib/resumeBuilder";

const T = "2026-11-01T00:00:00.000Z";
const tables: Record<string, unknown[]> = {
  resume_entries: [
    { id: "mercy", kind: "experience", title: "Staff Nurse", org: "Mercy General", tech: null, dates_text: "2022 – Present", url: null, raw_tex: null, tags: [], created_at: T },
    { id: "clinic", kind: "experience", title: "Nurse Aide", org: "Northwind Clinic", tech: null, dates_text: "2020 – 2022", url: null, raw_tex: null, tags: [], created_at: T },
  ],
  resume_bullets: [
    { id: "m0", entry_id: "mercy", body: "Precepted 6 new nurses", format: "plain", tags: [], source: "import", created_at: T },
    { id: "c0", entry_id: "clinic", body: "Took vitals for 30 patients a shift", format: "plain", tags: [], source: "import", created_at: T },
  ],
  resume_skill_lines: [],
  resume_templates: [{
    id: "tnurse", name: "Nursing", tag_key: "tnurse", preamble_tex: "\\documentclass{article}", header_tex: "", skills_open_tex: "",
    section_order: ["Experience", "Skills"], base_selection: { entries: [{ entry_id: "mercy", bullet_ids: ["m0"] }], skill_lines: [] }, base_text: "", line_fit: null,
  }],
};
const rpcs: [string, Record<string, unknown>][] = [];
const query = (table: string) => {
  const b: Record<string, unknown> = {};
  for (const m of ["select", "order", "eq", "is", "in"]) b[m] = () => b;
  b.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: tables[table] ?? [], error: null }).then(ok);
  return b;
};
const answers: Record<string, unknown> = {
  update_resume_template: { status: "saved", row: { id: "x" }, action_id: "act-set" },
  add_resume_template: { status: "saved", row: { id: "tnew" }, action_id: "act-add" },
};
const client = { from: query, rpc: async (fn: string, args: Record<string, unknown>) => (rpcs.push([fn, args]), { data: answers[fn] ?? null, error: null }) };
vi.mock("@/utils/supabase/client", () => ({ createClient: () => client }));
vi.mock("next/link", async () => {
  const { createElement } = await import("react");
  return { default: ({ href, children, ...rest }: { href: string; children: unknown }) => createElement("a", { href, ...rest }, children as never) };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const { UseAsBase } = await import("@/components/resume/UseAsBase");

/** The base plus Northwind Clinic's entry: the draft to keep. */
function draft(): Draft {
  const bank = { entries: tables.resume_entries, bullets: tables.resume_bullets, skillLines: [] } as never;
  const d = draftFromBase({ id: "tnurse", name: "Nursing", sectionOrder: ["Experience", "Skills"], baseSelection: { entries: [{ entry_id: "mercy", bullet_ids: ["m0"] }], skill_lines: [] } }, bank);
  return { ...d, entries: [...d.entries, { key: "e2", entryId: "clinic", fields: { kind: "experience", title: "Nurse Aide", org: "Northwind Clinic", datesText: "2020 – 2022" }, bullets: [{ key: "b2", body: "Took vitals for 30 patients a shift", format: "plain", bankId: "c0", origin: null }] }] };
}
const NEW_BASE = { entries: [{ entry_id: "mercy", bullet_ids: ["m0"] }, { entry_id: "clinic", bullet_ids: ["c0"] }], skill_lines: [] };
const NEW_TEXT = "EXPERIENCE\nStaff Nurse | Mercy General | 2022 – Present\n- Precepted 6 new nurses\n\nNurse Aide | Northwind Clinic | 2020 – 2022\n- Took vitals for 30 patients a shift";

let cleanup: (() => Promise<void>) | null = null;
beforeEach(() => {
  rpcs.length = 0;
});
afterEach(async () => {
  await cleanup?.();
  cleanup = null;
});
async function render(el: ReturnType<typeof createElement>) {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  await act(async () => root.render(el));
  cleanup = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
  return container;
}
const settle = async () => {
  for (let i = 0; i < 4; i++) await act(async () => new Promise((r) => setTimeout(r, 0)));
};
const click = async (page: HTMLElement, text: string) => {
  const b = [...page.querySelectorAll("button")].find((x) => x.textContent === text);
  if (!b) throw new Error(`No button "${text}" in: ${page.textContent}`);
  await act(async () => b.click());
  await settle();
};

it("Update Nursing: says what changes, writes nothing until confirmed, then one in-place update of the base and its text", async () => {
  const page = await render(createElement(UseAsBase, { template: { id: "tnurse", name: "Nursing" }, draft: draft() }));
  await click(page, "Update Nursing");
  expect(page.textContent).toContain("Adds 1 entry and 1 bullet.");
  expect(rpcs).toEqual([]);
  await click(page, "Update base");
  expect(rpcs).toEqual([["update_resume_template", {
    p_id: "tnurse", p_name: null, p_preamble_tex: null, p_header_tex: null, p_skills_open_tex: null, p_section_order: null,
    p_base_selection: NEW_BASE, p_base_text: NEW_TEXT,
  }]]);
});

it("Save as a new base: named, confirmed, then a copy of Nursing with only the copy's base set; Nursing isn't written", async () => {
  const onNew = vi.fn();
  const page = await render(createElement(UseAsBase, { template: { id: "tnurse", name: "Nursing" }, draft: draft(), mode: "new", onNew }));
  await click(page, "Save as a new base…");
  const input = page.querySelector("input")!;
  await act(async () => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    set.call(input, "ICU nursing");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await click(page, "Next");
  expect(rpcs).toEqual([]);
  await click(page, "Save ICU nursing");
  expect(rpcs).toEqual([
    ["add_resume_template", { p_source_id: "tnurse", p_name: "ICU nursing" }],
    ["update_resume_template", {
      p_id: "tnew", p_name: null, p_preamble_tex: null, p_header_tex: null, p_skills_open_tex: null, p_section_order: null,
      p_base_selection: NEW_BASE, p_base_text: NEW_TEXT,
    }],
  ]);
  expect(onNew).toHaveBeenCalledWith("tnew", "ICU nursing");
  expect(page.textContent).toContain("Nursing didn't change.");
});
