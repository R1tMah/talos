// The apply flow: the + sheet's link check, which writes an application edit needs, and
// jobsApi's calls and results (add_job, update_application_reminder, update_application +
// set_application_link under one Undo).

import { beforeEach, describe, expect, it, vi } from "vitest";

const { rpc, announceWrite, dataChanged } = vi.hoisted(() => ({ rpc: vi.fn(), announceWrite: vi.fn(), dataChanged: vi.fn() }));
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({ rpc }) }));
vi.mock("@/lib/undo", () => ({ announceWrite, dataChanged }));

import { captureLink } from "@/lib/capture/captureLink";
import { jobWrites } from "@/lib/jobWrites";
import { jobsApi, type NewJob } from "@/lib/jobsApi";
import type { JobDetails } from "@/lib/jobDetails";
import { jobHref } from "@/lib/jobHref";
import { tailorHref } from "@/lib/tailorHref";
import { linkHost } from "@/lib/linkHost";
import { fillPrompt, PROMPT_NOTE } from "@/lib/resume";

describe("captureLink", () => {
  it("keeps a web address, trimmed", () => {
    expect(captureLink("  https://www.mongodb.com/careers/jobs/123?gh_jid=1 ")).toEqual({ url: "https://www.mongodb.com/careers/jobs/123?gh_jid=1" });
    expect(captureLink("http://x.io/a")).toEqual({ url: "http://x.io/a" });
  });
  it("puts https:// in front of a bare address", () => {
    expect(captureLink("jobs.lever.co/acme/1")).toEqual({ url: "https://jobs.lever.co/acme/1" });
  });
  it("blank is no link", () => expect(captureLink("   ")).toEqual({ url: "" }));
  it("refuses what isn't a web address", () => {
    for (const t of ["mongodb", "ftp://x.com/a", "javascript:alert(1)", "https://", "two words.com"]) expect(captureLink(t)).toHaveProperty("error");
  });
  it("refuses one the database would", () => expect(captureLink(`https://x.com/${"a".repeat(2040)}`)).toHaveProperty("error"));
});

describe("hrefs", () => {
  it("an application's and a to-apply item's page and tailor screen", () => {
    expect(jobHref({ kind: "application", id: "a1" })).toBe("/tabs/applications/a1");
    expect(tailorHref({ kind: "application", id: "a1" })).toBe("/tabs/applications/a1/resume");
    expect(tailorHref({ kind: "reminder", id: "r1" })).toBe("/tabs/applications/to-apply/r1/resume");
  });
});

const app: JobDetails = { company: "MongoDB", position: "SWE", date: "2026-12-08", status: "Applied", resumeName: null, link: "" };

describe("jobWrites", () => {
  it("nothing changed, nothing written", () => expect(jobWrites(app, { ...app })).toEqual({ details: false, link: false }));
  it.each(["company", "position", "date", "status"] as const)("%s is update_application's", (k) => {
    expect(jobWrites(app, { ...app, [k]: "x" })).toEqual({ details: true, link: false });
  });
  it("the link alone is set_application_link's", () => expect(jobWrites(app, { ...app, link: "https://x.com" })).toEqual({ details: false, link: true }));
});

const saved = (row: Record<string, unknown>, action_id: string, kind?: string) => ({ data: { status: "saved", kind, row, action_id }, error: null });

describe("jobsApi.add", () => {
  beforeEach(() => (rpc.mockReset(), announceWrite.mockReset(), dataChanged.mockReset()));
  const role: NewJob = { company: "MongoDB", position: "SWE", link: "https://x.com/1", jobDescription: "JD", date: "2026-12-08", applied: false, status: "Applied" };

  it("sends everything in one add_job, and lands on the to-apply item", async () => {
    rpc.mockResolvedValue(saved({ id: "r1", company: "MongoDB" }, "a1", "reminder"));
    expect(await jobsApi.add(role)).toEqual({ status: "saved", kind: "reminder", id: "r1" });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("add_job", {
      p_company: "MongoDB", p_position: "SWE", p_url: "https://x.com/1", p_jd: "JD", p_date: "2026-12-08", p_applied: false, p_status: "Applied",
    });
    expect(announceWrite).toHaveBeenCalledWith("application_reminders", expect.objectContaining({ action_id: "a1" }));
    expect(dataChanged).toHaveBeenCalled();
  });
  it("already applied lands on the application", async () => {
    rpc.mockResolvedValue(saved({ id: "p1" }, "a1", "application"));
    expect(await jobsApi.add({ ...role, applied: true })).toEqual({ status: "saved", kind: "application", id: "p1" });
    expect(announceWrite).toHaveBeenCalledWith("applications", expect.anything());
  });
  it("the same open role is a conflict naming it, with nothing announced", async () => {
    rpc.mockResolvedValue({ data: { status: "conflict", existing: { id: "r0" } }, error: null });
    expect(await jobsApi.add(role)).toEqual({ status: "conflict", existingId: "r0" });
    expect(announceWrite).not.toHaveBeenCalled();
  });
  it("a missing function (migration not applied) is failed", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "PGRST202" } });
    expect(await jobsApi.add(role)).toEqual({ status: "failed" });
  });
});

describe("jobsApi.edit", () => {
  beforeEach(() => (rpc.mockReset(), announceWrite.mockReset(), dataChanged.mockReset()));

  it("a to-apply item is one update_application_reminder", async () => {
    rpc.mockResolvedValue(saved({ id: "r1" }, "a1"));
    const after = { ...app, status: null, position: "Senior SWE", link: "https://x.com" };
    expect(await jobsApi.edit({ kind: "reminder", id: "r1" }, { ...app, status: null }, after)).toEqual({ status: "saved", kind: "reminder", id: "r1" });
    expect(rpc.mock.calls).toEqual([["update_application_reminder", {
      p_id: "r1", p_company: "MongoDB", p_position: "Senior SWE", p_noted_date: "2026-12-08", p_url: "https://x.com",
    }]]);
  });

  it("an application's fields and link are two writes under one Undo, newest last", async () => {
    rpc.mockResolvedValueOnce(saved({ id: "p1", status: "Interview" }, "a1")).mockResolvedValueOnce(saved({ id: "p1", posting_url: "https://x.com" }, "a2"));
    await jobsApi.edit({ kind: "application", id: "p1" }, app, { ...app, status: "Interview", link: "https://x.com" });
    expect(rpc.mock.calls.map((c) => c[0])).toEqual(["update_application", "set_application_link"]);
    expect(rpc.mock.calls[0][1]).toEqual({
      p_id: "p1", p_company: "MongoDB", p_position: "SWE", p_applied_date: "2026-12-08", p_status: "Interview", p_resume_name: null,
    });
    expect(announceWrite).toHaveBeenCalledTimes(1);
    expect(announceWrite).toHaveBeenCalledWith("applications", { row: { id: "p1", posting_url: "https://x.com" }, action_id: "a2", action_ids: ["a1", "a2"] });
  });

  it("the resume name, no longer edited, goes back as the row had it, so saving doesn't clear it", async () => {
    rpc.mockResolvedValue(saved({ id: "p1" }, "a1"));
    const before = { ...app, resumeName: "cv-2024.pdf" };
    await jobsApi.edit({ kind: "application", id: "p1" }, before, { ...before, status: "Interview", resumeName: null });
    expect(rpc.mock.calls[0][1]).toMatchObject({ p_status: "Interview", p_resume_name: "cv-2024.pdf" });
  });

  it("only the link: one write", async () => {
    rpc.mockResolvedValue(saved({ id: "p1" }, "a2"));
    await jobsApi.edit({ kind: "application", id: "p1" }, app, { ...app, link: "https://x.com" });
    expect(rpc.mock.calls.map((c) => c[0])).toEqual(["set_application_link"]);
  });

  it("nothing changed: no write, no toast", async () => {
    expect(await jobsApi.edit({ kind: "application", id: "p1" }, app, { ...app })).toEqual({ status: "saved", kind: "application", id: "p1" });
    expect(rpc).not.toHaveBeenCalled();
    expect(announceWrite).not.toHaveBeenCalled();
  });

  it("quiet: no toast or reload, and every action id handed back for the caller's one Undo", async () => {
    rpc.mockResolvedValueOnce(saved({ id: "p1" }, "a1")).mockResolvedValueOnce(saved({ id: "p1", posting_url: "https://x.com" }, "a2"));
    const r = await jobsApi.edit({ kind: "application", id: "p1" }, app, { ...app, status: "Interview", link: "https://x.com" }, { quiet: true });
    expect(r).toEqual({ status: "saved", kind: "application", id: "p1", row: { id: "p1", posting_url: "https://x.com" }, actionIds: ["a1", "a2"] });
    expect(announceWrite).not.toHaveBeenCalled();
    expect(dataChanged).not.toHaveBeenCalled();
  });

  it("quiet, with the link write failing: the field write's action still comes back", async () => {
    rpc.mockResolvedValueOnce(saved({ id: "p1" }, "a1")).mockResolvedValueOnce({ data: { status: "invalid", detail: "Bad link" }, error: null });
    const r = await jobsApi.edit({ kind: "application", id: "p1" }, app, { ...app, status: "Interview", link: "https://x.com" }, { quiet: true });
    expect(r).toEqual({ status: "invalid", detail: "Bad link", actionIds: ["a1"] });
  });

  it("quiet, a to-apply item: its one action", async () => {
    rpc.mockResolvedValue(saved({ id: "r1" }, "a1"));
    const r = await jobsApi.edit({ kind: "reminder", id: "r1" }, { ...app, status: null }, { ...app, status: null, position: "X" }, { quiet: true });
    expect(r).toEqual({ status: "saved", kind: "reminder", id: "r1", row: { id: "r1" }, actionIds: ["a1"] });
    expect(announceWrite).not.toHaveBeenCalled();
  });

  it("a failed field write skips the link and reports it", async () => {
    rpc.mockResolvedValue({ data: { status: "not_found" }, error: null });
    expect(await jobsApi.edit({ kind: "application", id: "p1" }, app, { ...app, company: "X", link: "https://x.com" })).toEqual({ status: "not_found" });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(announceWrite).not.toHaveBeenCalled();
  });
});

describe("linkHost", () => {
  it("shows the site, without www", () => expect(linkHost("https://www.mongodb.com/careers/jobs/1")).toBe("mongodb.com"));
  it("falls back to the link", () => expect(linkHost("not a url")).toBe("not a url"));
});

describe("the prompt editor's placeholder note", () => {
  it("names exactly what fillPrompt fills in", () => {
    const named = [...PROMPT_NOTE.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[0]);
    const filled = named.filter((p) => fillPrompt(p, { job_description: "J", resume: "R", company: "C", role: "P" }) !== p);
    expect(filled).toEqual(named);
    expect(fillPrompt("{{job_description}}{{resume}}{{company}}{{role}}", { job_description: "J", resume: "R", company: "C", role: "P" })).toBe("JRCP");
    expect(named).toHaveLength(4);
  });
});
