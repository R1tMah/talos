// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

const rpc = vi.fn(async (..._args: unknown[]) => ({ data: { status: "saved", action_id: "a1", row: {} }, error: null }));
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({ rpc }) }));

const { JobStageActions } = await import("@/components/resume/JobStageActions");
const { stageWords } = await import("@/lib/recruiting/stageWords");
import type { OpportunityDetail } from "@/lib/recruiting/useOpportunityDetail";
import type { JobTarget } from "@/lib/resumeData";

const job = (over: Partial<JobTarget> = {}): JobTarget => ({
  kind: "application", id: "app1", company: "Northwind", position: "Nurse", status: "Applied", date: "2026-12-02",
  jobDescription: "", jobDescriptionUpdatedAt: null, postingUrl: "", resumeName: null, applicationId: "app1", ...over,
});
const statuses: OpportunityDetail["statuses"] = [
  { name: "Applied", stage: "applied" }, { name: "Interview", stage: "interview" }, { name: "Interview 2", stage: null },
  { name: "Rejected", stage: "closed" }, { name: "Withdrawn", stage: "closed" },
];
const detail = (stage: OpportunityDetail["stage"]): OpportunityDetail => ({ stage, closureReason: null, savedOn: null, nextActionId: null, history: [], statuses });
const list = statuses.map((s) => ({ id: s.name, name: s.name, key: null, removed: false }));

let cleanup: (() => Promise<void>) | null = null;
afterEach(async () => {
  await cleanup?.();
  cleanup = null;
  rpc.mockClear();
});

async function render(j: JobTarget, d: OpportunityDetail | null) {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  await act(async () => root.render(createElement(JobStageActions, { job: j, detail: d, statuses: list, onEdit() {} })));
  cleanup = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
  const primary = () => container.querySelector(".btn-primary")?.textContent;
  return { container, primary };
}

it("saved: Mark applied is the primary action", async () => {
  const { primary } = await render(job({ kind: "reminder", status: null }), detail("saved"));
  expect(primary()).toBe("Mark applied");
});

it("applied, in progress and unclassified: Change status, which says what closes it", async () => {
  for (const stage of ["applied", "interview", null] as const) {
    const { primary } = await render(job(), detail(stage));
    expect(primary()).toBe("Change status");
    await cleanup!();
  }
  const { container } = await render(job(), detail("interview"));
  await act(async () => container.querySelector<HTMLButtonElement>(".btn-primary")!.click());
  expect(document.body.textContent).toContain("Rejected, Withdrawn close it.");
});

it("closed: Reopen offers only open statuses and saves the pick, keeping the resume name it was logged with", async () => {
  const { container, primary } = await render(job({ status: "Rejected", resumeName: "cv-2024.pdf" }), detail("closed"));
  expect(primary()).toBe("Reopen");
  await act(async () => container.querySelector<HTMLButtonElement>(".btn-primary")!.click());
  const select = document.body.querySelector<HTMLSelectElement>(".sheet select")!;
  const options = [...select.options].filter((o) => !o.disabled).map((o) => o.value);
  expect(options).toEqual(["Applied", "Interview", "Interview 2"]);
  await act(async () => {
    select.value = "Interview";
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await act(async () => document.body.querySelector<HTMLFormElement>(".sheet form")!.requestSubmit());
  expect(rpc).toHaveBeenCalledWith("update_application", expect.objectContaining({ p_id: "app1", p_status: "Interview", p_applied_date: "2026-12-02", p_resume_name: "cv-2024.pdf" }));
});

it("stage words stay profession-neutral", () => {
  const all = [null, "saved", "applied", "assessment", "interview", "offer", "closed"].map((s) => stageWords(s as never, null));
  for (const r of ["rejected", "withdrawn", "accepted", "no_response"] as const) all.push(stageWords("closed", r));
  expect(all.join(" ")).not.toMatch(/\bOA\b|leetcode|online assessment|coding/i);
});

it("a closure reason reads the same on the job page, in the stage picker and in Closed's counts", async () => {
  const { STAGE_OPTIONS } = await import("@/lib/recruiting/STAGE_OPTIONS");
  const { CLOSURE_LABELS } = await import("@/lib/recruiting/CLOSURE_LABELS");
  for (const r of ["rejected", "withdrawn", "accepted", "no_response"] as const) {
    const word = CLOSURE_LABELS[r].toLowerCase();
    expect(stageWords("closed", r)).toBe(`Closed · ${word}`);
    expect(STAGE_OPTIONS.find((o) => o.closureReason === r)!.label).toBe(`Closed — ${word}`);
  }
});
