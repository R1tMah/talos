// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { JobTarget } from "@/lib/resumeData";

// A stand-in database that records what's read. Bank tables answer with text that must never
// reach the prompt: a saved resume is its frozen snapshot, not the bank as it is now.
let templates: { id: string; name: string; base_text: string | null }[] = [];
let savedRows: Record<string, unknown>[] = [];
let wording: string | null = null;
const read: string[] = [];
const query = (table: string) => {
  read.push(table);
  const data =
    table === "settings" ? { resume_prompt: wording }
    : table === "resume_templates" ? templates
    : table === "resume_bullets" ? [{ body: "CURRENT BANK TEXT" }]
    : [];
  const b: Record<string, unknown> = {};
  for (const m of ["select", "order", "eq", "is", "in", "limit"]) b[m] = () => b;
  b.maybeSingle = b.single = () => b;
  b.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data, error: null }).then(ok);
  return b;
};
const client = {
  from: query,
  rpc: async (fn: string) => (read.push(`rpc:${fn}`), { data: fn === "list_resume_files" ? savedRows : null, error: null }),
  auth: { getClaims: async () => ({ data: null }), getSession: async () => ({ data: { session: null } }) },
};
vi.mock("@/utils/supabase/client", () => ({ createClient: () => client }));
vi.mock("next/link", async () => {
  const { createElement } = await import("react");
  return { default: ({ href, children, ...rest }: { href: string; children: unknown }) => createElement("a", { href, ...rest }, children as never) };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const { CopyPrompt } = await import("@/components/resume/CopyPrompt");
const { ResumeToolsSection } = await import("@/components/resume/ResumeToolsSection");
const { STARTER_PROMPT } = await import("@/lib/resume");
const { aiOffStore } = await import("@/lib/ai/aiOffStore");

const JOB: JobTarget = {
  kind: "application", id: "app1", company: "Northwind Clinic", position: "Charge Nurse", status: "Applied", date: "2026-12-02",
  jobDescription: "Lead the night shift.", jobDescriptionUpdatedAt: null, postingUrl: "", resumeName: null, applicationId: "app1",
};
const SNAPSHOT = {
  id: "r1", created_at: "2026-12-03T15:00:00Z", pdf_name: null, pdf_path: null, tex_hash: "h", template_id: "t1",
  selection: {
    sectionOrder: ["Experience", "Skills"],
    entries: [{ kind: "experience", title: "Staff Nurse", org: "Mercy General", datesText: "2022 – Present", bullets: [{ body: "Precepted 6 new nurses", format: "plain", id: "b1" }] }],
    skillLines: [{ category: "Certifications", body: "BLS, ACLS" }],
  },
};
const SNAPSHOT_TEXT = "EXPERIENCE\nStaff Nurse | Mercy General | 2022 – Present\n- Precepted 6 new nurses\n\nSKILLS\nCertifications: BLS, ACLS";

const writeText = vi.fn(async (_: string) => {});
let cleanup: (() => Promise<void>) | null = null;
beforeEach(() => {
  templates = [];
  savedRows = [];
  wording = null;
  read.length = 0;
  writeText.mockClear();
  localStorage.clear();
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
});
afterEach(async () => {
  await cleanup?.();
  cleanup = null;
});

async function render(el: ReturnType<typeof createElement>) {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  await act(async () => root.render(el));
  await act(async () => new Promise((r) => setTimeout(r, 0)));
  cleanup = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
  return container;
}

const included = (page: HTMLElement) => [...page.querySelectorAll("ul li")].map((li) => li.textContent);
const copyButton = (page: HTMLElement) => [...page.querySelectorAll("button")].find((b) => b.textContent === "Copy as prompt")!;
async function copy(page: HTMLElement) {
  await act(async () => copyButton(page).click());
  return writeText.mock.calls.at(-1)![0];
}
async function choose(page: HTMLElement, value: string) {
  const select = page.querySelector("select")!;
  await act(async () => {
    select.value = value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

it("a base resume: the list names it, and the copy is the wording filled with exactly those four things", async () => {
  templates = [{ id: "t1", name: "General", base_text: "BASE TEXT" }];
  wording = "{{company}} / {{role}} / {{job_description}} / {{resume}}";
  const page = await render(createElement(CopyPrompt, { target: JOB }));
  expect(page.querySelector("select")).toBeNull();
  expect(included(page)).toEqual(["The job description", "General base resume", "Company: Northwind Clinic", "Role: Charge Nurse"]);
  expect(await copy(page)).toBe("Northwind Clinic / Charge Nurse / Lead the night shift. / BASE TEXT");
});

it("a resume saved for this job: its frozen snapshot's text, never the bank as it is now", async () => {
  templates = [{ id: "t1", name: "General", base_text: "BASE TEXT" }];
  savedRows = [SNAPSHOT, { ...SNAPSHOT, id: "r2", selection: null, pdf_path: "u/app1/x.pdf" }];
  wording = "{{resume}}";
  const page = await render(createElement(CopyPrompt, { target: JOB }));
  // The PDF-only row has no text to give, so it isn't offered.
  expect([...page.querySelectorAll("option")].map((o) => o.value)).toEqual(["base:t1", "saved:r1"]);
  await choose(page, "saved:r1");
  expect(included(page)).toEqual([expect.stringMatching(/^Resume saved for this job \(Dec 3, /)]);
  expect(await copy(page)).toBe(SNAPSHOT_TEXT);
  expect(read).not.toContain("resume_bullets");
  expect(read).not.toContain("resume_entries");
  // Remembered on this device: the next job opens on its own newest saved resume.
  expect(localStorage.getItem("talos.resumeBase")).toBe("@saved");
});

it("lists only what the wording asks for, and touches only the wording, bases and saved resumes", async () => {
  templates = [{ id: "t1", name: "General", base_text: "BASE TEXT" }];
  wording = "Tailor for {{role}}:\n{{job_description}}";
  const page = await render(createElement(CopyPrompt, { target: JOB }));
  expect(included(page)).toEqual(["The job description", "Role: Charge Nurse"]);
  expect(await copy(page)).toBe("Tailor for Charge Nurse:\nLead the night shift.");
  expect(new Set(read)).toEqual(new Set(["settings", "resume_templates", "rpc:list_resume_files"]));
});

it("without a job description it's disabled, with the reason", async () => {
  const page = await render(createElement(CopyPrompt, { target: { ...JOB, jobDescription: "  " } }));
  expect(copyButton(page).disabled).toBe(true);
  expect(page.textContent).toContain("Save a job description first");
});

it("an upload-only account: no Tailor resume, no base setup, just the optional link and a prompt with the resume left blank", async () => {
  const page = await render(createElement(ResumeToolsSection, { job: JOB }));
  expect(page.querySelector('section[aria-label="Tailor resume"]')).toBeNull();
  const link = [...page.querySelectorAll("a")].find((a) => a.textContent === "Build from sections (advanced)");
  expect(link?.getAttribute("href")).toBe("/tabs/resume/base");
  expect(included(page)).toEqual(["The job description", "No resume (left blank)", "Company: Northwind Clinic", "Role: Charge Nurse"]);
  expect(page.textContent).not.toMatch(/\bSWE\b|AI\/ML|LaTeX|Overleaf|Resume › Base|base resume/);
  expect(await copy(page)).toContain("MY RESUME\n");
});

it("an account with a base keeps Tailor resume where it was", async () => {
  templates = [{ id: "t1", name: "General", base_text: "BASE TEXT" }];
  const page = await render(createElement(ResumeToolsSection, { job: JOB }));
  expect(page.querySelector('section[aria-label="Tailor resume"] a')?.getAttribute("href")).toBe("/tabs/applications/app1/resume");
  expect(page.textContent).not.toContain("Build from sections");
});

const fold = (page: HTMLElement) => page.querySelector("details.fold") as HTMLDetailsElement;
const closedRow = (page: HTMLElement) => [...fold(page).querySelectorAll(":scope > summary .fold-title, :scope > summary .fold-summary")].map((e) => e.textContent);

it("Resume tools is one closed row saying what's inside; opening it shows Tailor resume and Copy as prompt as rows", async () => {
  templates = [{ id: "t1", name: "General", base_text: "BASE TEXT" }];
  const page = await render(createElement(ResumeToolsSection, { job: JOB }));
  expect(fold(page).open).toBe(false);
  expect(closedRow(page)).toEqual(["Resume tools", "Tailor, Copy as prompt"]);
  await act(async () => (fold(page).querySelector("summary") as HTMLElement).click());
  expect(fold(page).open).toBe(true);
  const body = fold(page).querySelector(":scope > .fold-body")!;
  expect([...body.querySelectorAll(":scope > section")].map((e) => e.getAttribute("aria-label"))).toEqual(["Tailor resume", "Copy as prompt"]);
});

it("in no-AI mode Resume tools leaves out Copy as prompt, row and summary both", async () => {
  templates = [{ id: "t1", name: "General", base_text: "BASE TEXT" }];
  aiOffStore.set(true);
  try {
    const page = await render(createElement(ResumeToolsSection, { job: JOB }));
    expect(closedRow(page)).toEqual(["Resume tools", "Tailor"]);
    expect(page.querySelector('section[aria-label="Copy as prompt"]')).toBeNull();
  } finally {
    aiOffStore.set(false);
  }
});

it("What’s included is folded under the button, closed, yet holds the whole list", async () => {
  templates = [{ id: "t1", name: "General", base_text: "BASE TEXT" }];
  const page = await render(createElement(CopyPrompt, { target: JOB }));
  const what = page.querySelector('section[aria-label="Copy as prompt"] details') as HTMLDetailsElement;
  expect(what.querySelector("summary")!.textContent).toBe("What’s included ");
  expect(what.open).toBe(false);
  expect([...what.querySelectorAll("li")].map((li) => li.textContent)).toEqual(["The job description", "General base resume", "Company: Northwind Clinic", "Role: Charge Nurse"]);
});

it("the starter wording keeps to the given resume, asks for edits to review, and fills all four", () => {
  for (const slot of ["{{job_description}}", "{{resume}}", "{{company}}", "{{role}}"]) expect(STARTER_PROMPT).toContain(slot);
  expect(STARTER_PROMPT).toContain("Use only what is already in my resume.");
  expect(STARTER_PROMPT).toContain("Do not add achievements, numbers, employers, job titles, skills, qualifications or dates that are not there.");
  expect(STARTER_PROMPT).toMatch(/for me to review/);
  expect(STARTER_PROMPT).not.toMatch(/\bSWE\b|software|engineer|AI\/ML|LaTeX/i);
});
