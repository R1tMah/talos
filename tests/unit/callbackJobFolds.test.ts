// @vitest-environment happy-dom
// The callback screen's job panel: Job description, Resume files and Attachments as closed folds
// with their summaries, read-only, each empty one saying where to add it. The debrief's Job sheet
// keeps the plain cards.

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

let app: Record<string, unknown> = {};
let files: unknown[] = [];
let attachments: unknown[] = [];
const query = (table: string) => {
  const b: Record<string, unknown> = {};
  for (const m of ["select", "order", "limit", "eq", "is", "in", "not", "gte", "lte", "or"]) b[m] = () => b;
  b.maybeSingle = b.single = () => b;
  b.then = (ok: (v: unknown) => unknown) =>
    Promise.resolve(
      table === "callbacks" ? { data: { application_id: "app1" }, error: null }
      : table === "applications" ? { data: app, error: null }
      : { data: [], error: null },
    ).then(ok);
  return b;
};
const client = {
  from: query,
  rpc: async (fn: string) =>
    fn === "list_resume_files" ? { data: files, error: null }
    : fn === "list_job_attachments" ? { data: attachments, error: null }
    : { data: null, error: { code: "PGRST202" } },
  auth: { getClaims: async () => ({ data: null }), getSession: async () => ({ data: { session: null } }) },
};
vi.mock("@/utils/supabase/client", () => ({ createClient: () => client }));
vi.mock("next/link", async () => {
  const { createElement } = await import("react");
  return { default: ({ href, children, ...rest }: { href: string; children: unknown }) => createElement("a", { href, ...rest }, children as never) };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const { CallbackJob, ApplicationJobPanel } = await import("@/components/resume/CallbackJob");

const APP = {
  id: "app1", company: "City Library", position: "Library Assistant", status: "Interview", applied_date: "2026-12-02",
  resume_name: null, posting_url: "", job_description: "", job_description_updated_at: null,
};

let cleanup: (() => Promise<void>) | null = null;
afterEach(async () => {
  await cleanup?.();
  cleanup = null;
});

async function render(el: ReturnType<typeof createElement>) {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  await act(async () => root.render(el));
  for (let i = 0; i < 4; i++) await act(async () => new Promise((r) => setTimeout(r, 0)));
  cleanup = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
  return container;
}

const folds = (page: HTMLElement) => [...page.querySelectorAll<HTMLDetailsElement>("details.fold")].map((d) => ({
  title: d.querySelector(".fold-title")!.textContent,
  summary: d.querySelector(".fold-summary")!.textContent,
  open: d.open,
  body: d.querySelector(".fold-body")!.textContent,
}));

it("empty: three closed folds that say so, each pointing to the application, and no way to edit here", async () => {
  app = APP;
  files = [];
  attachments = [];
  const page = await render(createElement(CallbackJob, { callbackId: "cb1", variant: "inline" }));
  expect(folds(page)).toEqual([
    { title: "Job description", summary: "None saved", open: false, body: "Add it on the application." },
    { title: "Resume files", summary: "None saved", open: false, body: "Attach it on the application." },
    { title: "Attachments", summary: "None", open: false, body: "Add them on the application." },
  ]);
  expect(page.querySelectorAll("details button")).toHaveLength(0);
  expect(page.querySelector('a[href="/tabs/applications/app1"]')?.textContent).toBe("Open application");
  expect(page.textContent).not.toMatch(/No resume saved|No attachments|None saved\./);
});

it("filled: the posting's first line, the file count (open, as on the job page) and what's attached", async () => {
  app = { ...APP, job_description: "\nShelve returns and run story time.\nWeekends." };
  files = [{ id: "f1", pdf_name: "resume.pdf", pdf_path: "u/f1.pdf", pdf_bytes: 2048, created_at: "2026-12-02T10:00:00Z", tex_hash: null }];
  attachments = [
    { id: "a1", kind: "file", label: "Packet", body: null, url: null, file_path: "u/a1.pdf", file_name: "packet.pdf", file_type: "application/pdf", file_bytes: 10, created_at: "2026-12-03T10:00:00Z" },
    { id: "a2", kind: "link", label: "Posting", body: null, url: "https://example.org", file_path: null, file_name: null, file_type: null, file_bytes: null, created_at: "2026-12-03T10:00:00Z" },
  ];
  const page = await render(createElement(CallbackJob, { callbackId: "cb1", variant: "inline" }));
  expect(folds(page).map(({ title, summary, open }) => ({ title, summary, open }))).toEqual([
    { title: "Job description", summary: "Shelve returns and run story time.", open: false },
    { title: "Resume files", summary: "1 saved", open: true },
    { title: "Attachments", summary: "1 file, 1 link", open: false },
  ]);
  expect(page.textContent).not.toMatch(/on the application\./);
  expect(page.querySelector('button[aria-label="Remove resume.pdf"]')).toBeNull();
});

it("the debrief's Job sheet keeps the plain cards", async () => {
  app = APP;
  files = [];
  attachments = [];
  const page = await render(createElement(ApplicationJobPanel, { applicationId: "app1", link: false }));
  expect(page.querySelectorAll("details.fold")).toHaveLength(0);
  expect([...page.querySelectorAll("section[aria-label]")].map((e) => e.getAttribute("aria-label"))).toEqual(["Job description", "Resume", "Attachments"]);
});
