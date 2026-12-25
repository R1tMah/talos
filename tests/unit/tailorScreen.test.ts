// @vitest-environment happy-dom
// A job's Tailor screen (9D review): a base removed while it's open (on Templates, or by Undo of
// Save as a new base after Switch to it) moves the screen to the base it now shows, with that
// base's own draft, never the removed base's draft under another base's name; and no-AI mode
// hides Copy as prompt here as on the job page.
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

const T = "2026-11-01T00:00:00.000Z";
const template = (id: string, name: string, entry: string, bullet: string) => ({
  id, name, tag_key: id, preamble_tex: "\\documentclass{article}", header_tex: "", skills_open_tex: "", created_at: T, deleted_at: null,
  section_order: ["Experience", "Skills"], base_selection: { entries: [{ entry_id: entry, bullet_ids: [bullet] }], skill_lines: [] }, base_text: "", line_fit: null,
});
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
  resume_templates: [template("tnurse", "Nursing", "mercy", "m0"), template("ticu", "ICU nursing", "clinic", "c0")],
  application_reminders: [{
    id: "r1", company: "Mercy", position: "RN", noted_date: "2026-12-01", deleted_at: null, application_id: null, posting_url: "",
    job_description: "", job_description_updated_at: null, applications: null,
  }],
  settings: [{ resume_prompt: null }],
};
const query = (table: string) => {
  const b: Record<string, unknown> = {};
  for (const m of ["select", "order", "eq", "is", "in", "neq", "limit"]) b[m] = () => b;
  const rows = () => tables[table] ?? [];
  b.maybeSingle = () => Promise.resolve({ data: rows()[0] ?? null, error: null });
  b.single = () => Promise.resolve({ data: rows()[0] ?? null, error: null });
  b.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: rows(), error: null }).then(ok);
  return b;
};
let aiEnabled = true;
const client = {
  from: (table: string) => {
    if (table === "account_access") tables.account_access = [{ ai_enabled: aiEnabled }];
    return query(table);
  },
  rpc: async () => ({ data: [], error: null }),
  auth: { getClaims: async () => ({ data: { claims: { sub: "u1" } } }) },
};
vi.mock("@/utils/supabase/client", () => ({ createClient: () => client }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: () => {}, push: () => {} }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));
vi.mock("next/link", async () => {
  const { createElement } = await import("react");
  return { default: ({ href, children, ...rest }: { href: string; children: unknown }) => createElement("a", { href, ...rest }, children as never) };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const { ResumeBuilder } = await import("@/components/resume/ResumeBuilder");
const { dataChanged } = await import("@/lib/undo");

let cleanup: (() => Promise<void>) | null = null;
afterEach(async () => {
  await cleanup?.();
  cleanup = null;
  localStorage.clear();
  aiEnabled = true;
});
async function render() {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  await act(async () => root.render(createElement(ResumeBuilder, { kind: "reminder", id: "r1" })));
  cleanup = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
  await settle();
  return container;
}
const settle = async () => {
  for (let i = 0; i < 6; i++) await act(async () => new Promise((r) => setTimeout(r, 0)));
};

it("removing the open base switches the screen and its draft to the base it shows", async () => {
  const container = await render();
  const draftCard = () => container.querySelector('section[aria-label="This job\'s draft"]')!;
  const drafted = () => [...container.querySelectorAll('[role="group"][aria-label="Experience"]')].map((g) => g.textContent).join(" ");
  const select = draftCard().querySelector("select")!;
  await act(async () => {
    select.value = "ticu";
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await settle();
  expect(drafted()).toContain("Northwind Clinic");

  tables.resume_templates = tables.resume_templates.filter((t) => (t as { id: string }).id !== "ticu");
  await act(async () => dataChanged());
  await settle();
  expect(draftCard().textContent).toContain("started from Nursing");
  expect(drafted()).toContain("Mercy General");
  expect(drafted()).not.toContain("Northwind Clinic");
});

it("Copy as prompt shows with AI on and is hidden in no-AI mode", async () => {
  let page = await render();
  expect(page.querySelector('section[aria-label="Copy as prompt"]')).not.toBeNull();
  await cleanup!();
  cleanup = null;
  aiEnabled = false;
  page = await render();
  expect(page.querySelector('section[aria-label="This job\'s draft"]')).not.toBeNull();
  expect(page.querySelector('section[aria-label="Copy as prompt"]')).toBeNull();
});

it("on a phone the panel switch (Bank, Preview, Saved versions) is 44px tall like the workspace's buttons", async () => {
  const { readFileSync } = await import("node:fs");
  const css = readFileSync(`${process.cwd()}/components/resume/builder.module.css`, "utf8");
  const phone = css.slice(css.indexOf("@media (max-width: 600px)"));
  expect(phone).toMatch(/\.workspace :global\(\.seg\) button \{\s*height: 44px;/);
});
