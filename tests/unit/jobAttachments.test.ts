// Job attachments: the checks the app makes before writing (lib/jobAttachments.ts), and
// static checks that they match the migration. The database side is in
// tests/db/job_attachments.sql.

import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  ATTACHMENT_ACCEPT, ATTACHMENT_TYPES, MAX_ATTACHMENT_BYTES, attachmentPath, attachmentPurgeWhat, attachmentType,
  checkAttachment, classifyInfo, linkHost, normalizeLink, opensInBrowser, typeWord,
} from "@/lib/jobAttachments";
import { describeRow } from "@/lib/actionText";

const migration = readFileSync(new URL("../../supabase/migrations/20261208150000_job_attachments.sql", import.meta.url), "utf8");

describe("attachmentType", () => {
  it("takes the browser's type when it's allowed", () => {
    expect(attachmentType({ name: "a.pdf", type: "application/pdf" })).toBe("application/pdf");
    expect(attachmentType({ name: "IMG_1.HEIC", type: "image/heic" })).toBe("image/heic");
  });
  it("maps other names for the same type", () => {
    expect(attachmentType({ name: "x", type: "image/jpg" })).toBe("image/jpeg");
    expect(attachmentType({ name: "x", type: "text/rtf" })).toBe("application/rtf");
    expect(attachmentType({ name: "x", type: "text/plain; charset=utf-8" })).toBe("text/plain");
  });
  it("falls back to the extension when the type is missing or generic", () => {
    expect(attachmentType({ name: "IMG_2041.HEIC", type: "" })).toBe("image/heic");
    expect(attachmentType({ name: "packet.pages", type: "application/zip" })).toBe("application/vnd.apple.pages");
    expect(attachmentType({ name: "notes.md", type: "application/octet-stream" })).toBe("text/markdown");
    expect(attachmentType({ name: "cv.docx", type: "" })).toBe("application/vnd.openxmlformats-officedocument.wordprocessingml.document");
  });
  it("refuses anything else, HTML and SVG included", () => {
    expect(attachmentType({ name: "page.html", type: "text/html" })).toBeNull();
    expect(attachmentType({ name: "logo.svg", type: "image/svg+xml" })).toBeNull();
    expect(attachmentType({ name: "run.exe", type: "" })).toBeNull();
    expect(attachmentType({ name: "noext", type: "" })).toBeNull();
  });
});

describe("checkAttachment", () => {
  it("passes an allowed file up to 10 MB, with its type", () => {
    expect(checkAttachment({ name: "a.pdf", type: "application/pdf", size: MAX_ATTACHMENT_BYTES })).toEqual({ ok: true, type: "application/pdf" });
  });
  it("names the file and the limit when it's too big", () => {
    const r = checkAttachment({ name: "scan.pdf", type: "application/pdf", size: 12.34 * 1024 * 1024 });
    expect(r).toEqual({ ok: false, reason: "scan.pdf is 12.3 MB; the limit is 10 MB." });
  });
  it("refuses empty files and unknown types", () => {
    expect(checkAttachment({ name: "a.pdf", type: "application/pdf", size: 0 })).toEqual({ ok: false, reason: "a.pdf is empty." });
    expect(checkAttachment({ name: "a.zip", type: "application/zip", size: 10 }).ok).toBe(false);
  });
});

describe("classifyInfo and normalizeLink", () => {
  it("a lone web address is a link; a bare host gets https://", () => {
    expect(classifyInfo("  https://jobs.lever.co/acme/123 ")).toEqual({ kind: "link", url: "https://jobs.lever.co/acme/123" });
    expect(classifyInfo("greenhouse.io/acme?gh_jid=1")).toEqual({ kind: "link", url: "https://greenhouse.io/acme?gh_jid=1" });
    expect(classifyInfo("http://localhost:3000/x")).toEqual({ kind: "link", url: "http://localhost:3000/x" });
  });
  it("anything else is a note, kept exactly as typed", () => {
    expect(classifyInfo("Recruiter: Sam\nCall Tue 2pm")).toEqual({ kind: "note", body: "Recruiter: Sam\nCall Tue 2pm" });
    expect(classifyInfo("see https://x.com later")).toEqual({ kind: "note", body: "see https://x.com later" });
    expect(classifyInfo("onsite")).toEqual({ kind: "note", body: "onsite" });
    expect(classifyInfo("javascript:alert(1)")).toEqual({ kind: "note", body: "javascript:alert(1)" });
    expect(classifyInfo("   \n ")).toBeNull();
  });
  it("normalizeLink takes only http(s)", () => {
    expect(normalizeLink("ftp://a.com/x")).toBeNull();
    expect(normalizeLink("mailto:a@b.com")).toBeNull();
    expect(normalizeLink("https://intranet")).toBeNull();
    // A long link is still a link (the app then refuses it over 8,000 characters with a message).
    const long = `https://a.com/${"x".repeat(9000)}`;
    expect(classifyInfo(long)).toEqual({ kind: "link", url: long });
  });
  it("linkHost drops www.", () => {
    expect(linkHost("https://www.example.com/a")).toBe("example.com");
    expect(linkHost("not a url")).toBe("not a url");
  });
});

describe("small helpers", () => {
  it("path is the user's folder, the job's id, then a uuid, no name", () => {
    expect(attachmentPath("u", "p", "f")).toBe("u/p/f");
  });
  it("type words and what opens in a tab", () => {
    expect(typeWord("application/msword")).toBe("Word");
    expect(typeWord(null)).toBe("File");
    expect(opensInBrowser("application/pdf")).toBe(true);
    expect(opensInBrowser("image/heic")).toBe(false);
    expect(opensInBrowser("application/vnd.apple.pages")).toBe(false);
  });
  it("the picker accepts every allowed type", () => {
    for (const t of Object.keys(ATTACHMENT_TYPES)) expect(ATTACHMENT_ACCEPT.split(",")).toContain(t);
    expect(ATTACHMENT_ACCEPT).toContain(".heic");
  });
  it("purge wording", () => {
    expect(attachmentPurgeWhat({ removed: 2, leftover: 0, orphans: 1 })).toBe("2 removed attachments and 1 stray upload no attachment uses");
    expect(attachmentPurgeWhat({ removed: 0, leftover: 0, orphans: 0 })).toBe("nothing");
  });
  it("Undo toasts name the kind, never the label or text", () => {
    expect(describeRow("job_attachments", { kind: "note", label: "secret", body: "secret" })).toBe("job note");
    expect(describeRow("job_attachments", { kind: "file", label: "x.pdf" })).toBe("job file");
  });
});

describe("the migration", () => {
  it("allows exactly the types the app does", () => {
    const fn = /function public\.job_attachment_types\(\)[\s\S]*?array\[([\s\S]*?)\]::text\[\]/.exec(migration)?.[1] ?? "";
    const sqlTypes = [...fn.matchAll(/'([^']+)'/g)].map((m) => m[1]).sort();
    expect(sqlTypes).toEqual(Object.keys(ATTACHMENT_TYPES).sort());
  });
  it("sets the bucket to 10 MB, private", () => {
    expect(migration).toMatch(/values \('job-attachments', 'job-attachments', false, 10485760, public\.job_attachment_types\(\)\)/);
    expect(MAX_ATTACHMENT_BYTES).toBe(10485760);
  });
  it("keeps every table in undoable_table and adds job_attachments", () => {
    const list = /undoable_table[\s\S]*?array\[([\s\S]*?)\]\)/.exec(migration)?.[1] ?? "";
    for (const t of ["application_resumes", "resume_skill_lines", "saved_spends", "weights", "job_attachments"]) expect(list).toContain(`'${t}'`);
  });
  it("still moves resume files on apply, and now attachments too", () => {
    const fn = /create or replace function public\.close_apply_reminders\(\)[\s\S]*?\$\$;/.exec(migration)?.[0] ?? "";
    expect(fn).toContain("update public.application_resumes");
    expect(fn).toContain("v_dupe");
    expect(fn).toContain("update public.job_attachments");
  });
  it("keeps the extension's exact-capture rule (20261201100000_extension) on apply", () => {
    const fn = /create or replace function public\.close_apply_reminders\(\)[\s\S]*?\$\$;/.exec(migration)?.[0] ?? "";
    expect(fn).toContain("current_setting('talos.exact_capture', true)");
    expect(fn).toContain("(cardinality(v_open) = 1 and not v_exact)");
  });
  it("is still in the newest close_apply_reminders: attachments move, exact capture holds", () => {
    const dir = new URL("../../supabase/migrations/", import.meta.url);
    const newest = readdirSync(dir).filter((f) => /close_apply_reminders\(\)\s*\nreturns trigger/.test(readFileSync(new URL(f, dir), "utf8"))).sort().at(-1)!;
    const sql = readFileSync(new URL(newest, dir), "utf8");
    const fn = /create or replace function public\.close_apply_reminders\(\)[\s\S]*?\$\$;/.exec(sql)?.[0] ?? "";
    expect(fn).toContain("update public.job_attachments");
    expect(fn).toContain("'apply', 'job_attachments'");
    expect(fn).toContain("(cardinality(v_open) = 1 and not v_exact)");
  });
  it("grants no DELETE on the table and nothing to anon", () => {
    expect(migration).not.toMatch(/grant[^;]*delete[^;]*job_attachments/i);
    expect(migration).not.toMatch(/grant[^;]*to anon/i);
  });
});
