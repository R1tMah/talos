// Resume Studio, slice 1 (spec tests 1-24, 59-64, 65 and 67, the parts that are pure code).
// Database behavior is in tests/db/resume.sql; screens are checked by hand.

import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  checkPdf, companySlug, contactDetails, countLine, fillPrompt, fmtBytes, hasJobDescription, isSubstringSearch, MARK_END, MARK_START,
  MAX_PDF_BYTES, PDF_NAME_PREFIX, pdfName, pdfPath, SLUG_ACCENTS_FROM, SLUG_ACCENTS_TO, splitSnippet, STARTER_PROMPT,
} from "@/lib/resume";

const ROOT = new URL("../../", import.meta.url).pathname;
const read = (p: string) => readFileSync(`${ROOT}${p}`, "utf8");
const filesUnder = (dir: string): string[] =>
  readdirSync(`${ROOT}${dir}`, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? filesUnder(`${dir}/${d.name}`) : /\.(ts|tsx)$/.test(d.name) ? [`${dir}/${d.name}`] : [],
  );

const values = { job_description: "We use Kubernetes.\n\nMust love Go 🚀  ", resume: "Built things.", company: "Ramp", role: "SWE" };

describe("Copy as prompt (P)", () => {
  it("#P2 replaces every placeholder everywhere it appears, with the exact text", () => {
    const out = fillPrompt("{{company}} {{role}}\n{{job_description}}|{{resume}}|{{company}} again {{role}}", values);
    expect(out).toBe(`Ramp SWE\n${values.job_description}|Built things.|Ramp again SWE`);
  });

  it("#P2 leaves any other {{...}} alone", () => {
    expect(fillPrompt("{{name}} {{ company }} {{Company}} {{company}}", values)).toBe("{{name}} {{ company }} {{Company}} Ramp");
  });

  it("#P2 never substitutes inside a filled-in value, and $ patterns stay literal", () => {
    const out = fillPrompt("{{job_description}} / {{role}}", { ...values, job_description: "Pay: $& and $1, see {{role}}" });
    expect(out).toBe("Pay: $& and $1, see {{role}} / SWE");
  });

  it("the starter wording carries the job description and the resume", () => {
    expect(STARTER_PROMPT).toContain("{{job_description}}");
    expect(STARTER_PROMPT).toContain("{{resume}}");
    expect(STARTER_PROMPT).toContain("Use only what is already in my resume.");
  });

  it("#P1 needs a job description with text in it", () => {
    expect(hasJobDescription(null)).toBe(false);
    expect(hasJobDescription("")).toBe(false);
    expect(hasJobDescription(" \n\t")).toBe(false);
    expect(hasJobDescription("x")).toBe(true);
  });

  it("#P6 the copy makes no network request: Copy as prompt has no fetch or rpc of its own", () => {
    const src = read("components/resume/CopyPrompt.tsx");
    expect(src).not.toMatch(/\bfetch\s*\(/);
    expect(src).not.toMatch(/\.rpc\s*\(/);
    expect(src).not.toMatch(/\.from\s*\(/);
  });
});

describe("Search (S)", () => {
  it("#S3 short terms and terms with symbols use the substring fallback", () => {
    expect(isSubstringSearch("C++")).toBe(true);
    expect(isSubstringSearch("Go")).toBe(true);
    expect(isSubstringSearch("node.js")).toBe(true);
    expect(isSubstringSearch("C#")).toBe(true);
    expect(isSubstringSearch("machine learning ai")).toBe(true);
  });

  it("plain words of three or more letters use full-text search", () => {
    expect(isSubstringSearch("kubernetes")).toBe(false);
    expect(isSubstringSearch("  distributed   systems ")).toBe(false);
    expect(isSubstringSearch("Zürich")).toBe(false);
    expect(isSubstringSearch("k8s")).toBe(false);
    expect(isSubstringSearch("")).toBe(false);
  });

  it("#S1 splits a snippet into plain and highlighted parts", () => {
    expect(splitSnippet(`run ${MARK_START}Kubernetes${MARK_END} at scale … more ${MARK_START}kubernetes${MARK_END}`)).toEqual([
      { text: "run ", hit: false },
      { text: "Kubernetes", hit: true },
      { text: " at scale … more ", hit: false },
      { text: "kubernetes", hit: true },
    ]);
  });

  it("#S5 '<' and '&' stay text: parts are strings, nothing is parsed as HTML", () => {
    const parts = splitSnippet(`<script>alert(1)</script> & ${MARK_START}<b>${MARK_END}`);
    expect(parts).toEqual([
      { text: "<script>alert(1)</script> & ", hit: false },
      { text: "<b>", hit: true },
    ]);
    // The renderer puts each part in as a text child, never as markup.
    const src = read("components/resume/JdSearch.tsx");
    expect(src).not.toContain("dangerouslySetInnerHTML");
  });

  it("a stray or unclosed marker never hides text", () => {
    expect(splitSnippet(`a${MARK_END}b`)).toEqual([{ text: "ab", hit: false }]);
    expect(splitSnippet(`a${MARK_START}bc`)).toEqual([{ text: "abc", hit: false }]);
    expect(splitSnippet(`${MARK_START}${MARK_END}x`)).toEqual([{ text: "x", hit: false }]);
    expect(splitSnippet("")).toEqual([]);
  });

  it("#S2 the count line", () => {
    expect(countLine(12, 214, " Kubernetes ")).toBe("12 of 214 applications mention “Kubernetes”");
    expect(countLine(1, 214, "Go")).toBe("1 of 214 applications mentions “Go”");
    expect(countLine(0, 1, "x")).toBe("0 of 1 application mention “x”");
  });
});

describe("Resume files (F)", () => {
  const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]); // %PDF-1
  const text = new Uint8Array([0x48, 0x65, 0x6c, 0x6c, 0x6f]); // Hello

  it("#F1 a PDF under 5 MB passes", () => {
    expect(checkPdf({ type: "application/pdf", size: 180_000 }, pdf)).toEqual({ ok: true });
    expect(checkPdf({ type: "application/pdf", size: MAX_PDF_BYTES }, pdf)).toEqual({ ok: true });
  });

  it("#F2 a renamed text file is refused", () => {
    expect(checkPdf({ type: "text/plain", size: 5 }, text).ok).toBe(false);
  });

  it("#F2 a file over 5 MB is refused", () => {
    const r = checkPdf({ type: "application/pdf", size: MAX_PDF_BYTES + 1 }, pdf);
    expect(r).toEqual({ ok: false, reason: "That file is over 5 MB." });
  });

  it("#F2 a .pdf whose bytes don't start with %PDF is refused, whatever its content type", () => {
    expect(checkPdf({ type: "application/pdf", size: 5 }, text)).toEqual({ ok: false, reason: "That file isn't a PDF." });
    expect(checkPdf({ type: "application/pdf", size: 3 }, pdf.slice(0, 3)).ok).toBe(false);
  });

  it("a real PDF with the wrong content type is refused (both checks must pass)", () => {
    expect(checkPdf({ type: "application/octet-stream", size: 100 }, pdf).ok).toBe(false);
  });

  it("an empty file is refused", () => {
    expect(checkPdf({ type: "application/pdf", size: 0 }, new Uint8Array()).ok).toBe(false);
  });

  it("the path is the user's folder, the application's and a uuid; the file's name never appears", () => {
    expect(pdfPath("0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b", "2b1c5f3e-0000-4000-8000-000000000001", "9d6e7a10-0000-4000-8000-000000000002")).toBe(
      "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b/2b1c5f3e-0000-4000-8000-000000000001/9d6e7a10-0000-4000-8000-000000000002.pdf",
    );
  });

  it("sizes read plainly", () => {
    expect(fmtBytes(512)).toBe("512 B");
    expect(fmtBytes(184 * 1024)).toBe("184 KB");
    expect(fmtBytes(1.25 * 1024 * 1024)).toBe("1.3 MB");
    expect(fmtBytes(null)).toBe("");
  });
});

describe("PDF names (D65)", () => {
  const migration = read("supabase/migrations/20261126100000_resume_slice1.sql");

  it("#D65 Ramp on November 25, 2026", () => {
    expect(pdfName("Ramp", "2026-11-25")).toBe("ritvik_mahapatra_resume_11_25_2026_ramp.pdf");
  });

  it("#D65 the month and day are zero-padded", () => {
    expect(pdfName("Ramp", "2027-03-04")).toBe("ritvik_mahapatra_resume_03_04_2027_ramp.pdf");
  });

  it("#D65 company slugs: spaces and punctuation become one underscore, lowercased, trimmed", () => {
    expect(companySlug("Booz Allen Hamilton")).toBe("booz_allen_hamilton");
    expect(companySlug("AT&T")).toBe("at_t");
    expect(companySlug("  --Jane Street, LLC.  ")).toBe("jane_street_llc");
    expect(companySlug("O'Reilly & Sons")).toBe("o_reilly_sons");
    expect(companySlug("Société Générale")).toBe("societe_generale");
    expect(companySlug("x.ai")).toBe("x_ai");
    expect(companySlug("3M")).toBe("3m");
  });

  it("#D65 a company with no letters or digits is 'company'", () => {
    expect(companySlug("")).toBe("company");
    expect(companySlug("&&& !!")).toBe("company");
    expect(companySlug("株式会社")).toBe("company");
  });

  it("a very long company is cut to 60 characters, with no trailing underscore", () => {
    const slug = companySlug(`${"a".repeat(59)} b`);
    expect(slug).toBe("a".repeat(59));
    expect(companySlug("x".repeat(80)).length).toBe(60);
  });

  it("#D65 the second and third files that day get _2 and _3", () => {
    expect(pdfName("Ramp", "2026-11-25", 2)).toBe("ritvik_mahapatra_resume_11_25_2026_ramp_2.pdf");
    expect(pdfName("Ramp", "2026-11-25", 3)).toBe("ritvik_mahapatra_resume_11_25_2026_ramp_3.pdf");
  });

  it("the database names files the same way: same prefix (in one function) and accent table", () => {
    expect(PDF_NAME_PREFIX).toBe("ritvik_mahapatra_resume");
    expect(migration.split(`'${PDF_NAME_PREFIX}'`).length - 1).toBe(1);
    expect(migration).toContain(`'${SLUG_ACCENTS_FROM}'`);
    expect(migration).toContain(`'${SLUG_ACCENTS_TO}'`);
    expect([...SLUG_ACCENTS_FROM].length).toBe([...SLUG_ACCENTS_TO].length);
    expect(migration).toContain("'[^A-Za-z0-9]+', '_', 'g'");
    expect(migration).toContain("to_char(p_day, 'MM_DD_YYYY')");
    // The day is the owner's (owner_today), and the _N counts every row, removed ones too.
    expect(migration).toContain("v_day := coalesce(public.owner_today(), current_date);");
    expect(migration).toMatch(/exit when not exists \(select 1 from public\.application_resumes where pdf_name = v_name\);/);
  });

  it("the app shows the name the database chose, never the uploaded file's own name", () => {
    const data = read("lib/resumeData.ts");
    expect(data).not.toMatch(/p_name/);
    expect(data).toMatch(/createSignedUrl\(path, 60, downloadAs \? \{ download: downloadAs \} : undefined\)/);
  });
});

describe("Resume files on to-apply items (D67)", () => {
  const migration = read("supabase/migrations/20261126100000_resume_slice1.sql");

  it("#D67 a to-apply item's page shows the Resume row", () => {
    const page = read("components/resume/JobPage.tsx");
    expect(page).toContain("<ResumeFilesSection owner={data} folded />");
    expect(page).not.toMatch(/kind === "application" \? \(\s*<ResumeFilesSection/);
  });

  it("#D67 a resume row belongs to exactly one of an application or a to-apply item", () => {
    expect(migration).toContain("constraint one_parent check ((application_id is null) <> (reminder_id is null))");
    expect(migration).toMatch(/reminder_id uuid references public\.application_reminders \(id\)/);
  });

  it("#D67 applying moves the item's files, logging an actions row for each", () => {
    expect(migration).toMatch(/create or replace function public\.close_apply_reminders\(\)/);
    expect(migration).toMatch(/set application_id = new\.id, reminder_id = null/);
    expect(migration).toMatch(/values \('apply', 'application_resumes', v_before\.id, to_jsonb\(v_before\), to_jsonb\(v_row\)\)/);
  });

  it("both pages list files by one database rule that follows the item's link either way", () => {
    expect(read("lib/resumeData.ts")).toMatch(/rpc\("list_resume_files", \{\s*p_application_id: kind === "application" \? id : null,\s*p_reminder_id: kind === "reminder" \? id : null,/);
    expect(read("lib/resumeData.ts")).not.toMatch(/from\("application_resumes"\)/);
    expect(migration).toContain("create function public.list_resume_files(p_application_id uuid, p_reminder_id uuid)");
  });

  it("the reminder's application is embedded by its named key (application_resumes links the tables too)", () => {
    expect(read("lib/resumeData.ts")).toContain("applications!application_reminders_application_id_fkey(deleted_at)");
  });

  it("uploads go to the signed-in user's folder for the item", () => {
    expect(pdfPath("0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b", "7c1c5f3e-0000-4000-8000-000000000003", "9d6e7a10-0000-4000-8000-000000000002")).toBe(
      "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b/7c1c5f3e-0000-4000-8000-000000000003/9d6e7a10-0000-4000-8000-000000000002.pdf",
    );
    expect(read("lib/resumeData.ts")).toContain("pdfPath(userId, owner.id, crypto.randomUUID())");
    expect(read("lib/resumeData.ts")).toContain("const userId = await sessionUserId(db);");
  });
});

describe("Base resume text (P4)", () => {
  it("flags emails, phone numbers and profile links", () => {
    expect(contactDetails("Jane Doe · jane.doe+jobs@gmail.com · (555) 123-4567 · linkedin.com/in/jane · github.com/jane")).toEqual([
      "an email address", "a phone number", "a LinkedIn link", "a GitHub profile link",
    ]);
    expect(contactDetails("+1 555.123.4567")).toEqual(["a phone number"]);
  });

  it("leaves ordinary resume text alone", () => {
    expect(contactDetails("Cut p99 latency 40% across 12 services (2024 – 2025); ~500 req/s; github.com/org/repo/pulls")).toEqual([]);
  });
});

describe("Privacy and security (X)", () => {
  const SECRET = /job_description|application_resumes|resume_templates|base_text|resume_prompt|resumes['"]/;

  it("#X63 the review packet and the weekly email never read job descriptions or resumes", () => {
    for (const f of ["lib/reviewPacket.ts", ...filesUnder("lib/email")]) expect(read(f), f).not.toMatch(SECRET);
  });

  it("#X64 no chat tool reads or writes them", () => {
    for (const f of filesUnder("lib/agent")) expect(read(f), f).not.toMatch(SECRET);
    // Every applications read in chat names its columns, so it never loads a job description.
    for (const f of filesUnder("lib/agent")) expect(read(f), f).not.toMatch(/from\("applications"\)\.select\("\*"\)/);
  });

  it("#X62 resume code logs nothing (no job description or resume text in error logs)", () => {
    for (const f of [...filesUnder("components/resume"), "lib/resume.ts", "lib/resumeData.ts", "app/settings/resumes/page.tsx"])
      expect(read(f), f).not.toMatch(/console\.(log|error|warn|info)/);
  });

  const migration = read("supabase/migrations/20261126100000_resume_slice1.sql");

  it("#X59 #X60 the new tables are owner-only with no DELETE grant", () => {
    for (const t of ["resume_templates", "application_resumes"]) {
      expect(migration).toContain(`alter table public.${t} enable row level security;`);
      expect(migration).toMatch(new RegExp(`create policy owner_all on public\\.${t} for all to authenticated\\s+using \\(\\(select public\\.is_owner\\(\\)\\)\\)`));
    }
    const sql = migration.replace(/--.*$/gm, "");
    expect(sql).not.toMatch(/grant[^;]*\bdelete\b/i);
    expect(sql).not.toMatch(/grant[^;]*\bto\s+anon\b/i);
    expect(sql).toMatch(/revoke execute on function[\s\S]*from public, anon;/);
  });

  it("the resumes bucket is private, 5 MB and PDF only, and files can't be replaced or deleted", () => {
    expect(migration).toMatch(/values \('resumes', 'resumes', false, 5242880, array\['application\/pdf'\]\)/);
    const sql = migration.replace(/--.*$/gm, "");
    expect(sql).not.toMatch(/on storage\.objects for (update|delete|all)/);
    expect(sql).not.toMatch(/on storage\.objects[^;]*to (anon|public)/);
  });
});

describe("Review fixes", () => {
  it("the callback debrief's Job sheet has no link away (the debrief saves on Done, not on navigation)", () => {
    expect(read("components/resume/CallbackJob.tsx")).toMatch(/<ApplicationJobPanel applicationId=\{appId\} link=\{false\} \/>/);
  });

  it("the callback's Job panel follows a Details edit that relinks the callback", () => {
    expect(read("app/tabs/callbacks/[id]/page.tsx")).toContain(
      '<CallbackJob key={`${row.company}|${row.linked}`} callbackId={row.id} variant="inline" />',
    );
  });

  it("search reruns whenever the Applications list reloads (a delete or an Undo)", () => {
    expect(read("components/resume/JdSearch.tsx")).toMatch(/\}, \[q, refresh\]\);/);
    expect(read("components/ApplicationsScreen.tsx")).toContain("<JdSearch q={filter.q} refresh={data} />");
  });

  it("an applied reminder's page goes to its application, and the database refuses edits to its old copy", () => {
    expect(read("components/resume/JobPage.tsx")).toMatch(/router\.replace\(`\/tabs\/applications\/\$\{appliedAs\}`\)/);
    expect(read("supabase/migrations/20261126100000_resume_slice1.sql")).toContain("Already applied: edit the application''s job description.");
  });

  it("prompt Undo writes back only while the wording is still what that save wrote", () => {
    expect(read("lib/resumeData.ts")).toContain(`rpc("set_resume_prompt", { p_text: previous, p_if_current: text })`);
    expect(read("supabase/migrations/20261126100000_resume_slice1.sql")).toContain(
      "if p_if_current is not null and coalesce(v_before.resume_prompt, '') <> p_if_current then",
    );
  });

  it("search indexes and matches the same text, with < and > as spaces", () => {
    const sql = read("supabase/migrations/20261126100000_resume_slice1.sql");
    const expr = "to_tsvector('english', translate(coalesce(job_description, ''), '<>', '  '))";
    expect(sql).toContain(`using gin (${expr})`);
    expect(sql).toContain("to_tsvector('english', translate(coalesce(a.job_description, ''), '<>', '  ')) @@ v_tsq");
  });

  it("Mark applied names its reminder to the job description carry, and applying moves removed files too", () => {
    const sql = read("supabase/migrations/20261126100000_resume_slice1.sql");
    expect(sql).toContain("perform set_config('talos.applying_reminder', p_id::text, true);");
    expect(sql).toContain("perform set_config('talos.applying_reminder', '', true);");
    expect(sql).toMatch(/where f\.reminder_id = any \(v_ids\) or f\.application_id = any \(v_old_apps\)/);
  });

  it("uploaded PDFs aren't cached past their signed link's 60 seconds", () => {
    expect(read("lib/resumeData.ts")).toMatch(/upsert: false,[\s\S]{0,200}cacheControl: "0"/);
  });

  it("the new tables shed inherited default privileges before the grant", () => {
    const sql = read("supabase/migrations/20261126100000_resume_slice1.sql");
    const revoke = sql.indexOf("revoke all on public.resume_templates, public.application_resumes from anon, authenticated;");
    expect(revoke).toBeGreaterThan(-1);
    expect(revoke).toBeLessThan(sql.indexOf("grant select, insert, update on public.resume_templates, public.application_resumes to authenticated;"));
  });

  it("prompt Undo writes back what the database says was replaced", () => {
    expect(read("supabase/migrations/20261126100000_resume_slice1.sql")).toContain("'previous', coalesce(v_before.resume_prompt, '')");
    expect(read("lib/resumeData.ts")).toMatch(/p_text: previous/);
  });

  it("older application and reminder actions get the new keys, so their Undo isn't a conflict", () => {
    const sql = read("supabase/migrations/20261126100000_resume_slice1.sql");
    expect(sql).toMatch(/update public\.actions[\s\S]*where table_name in \('applications', 'application_reminders'\)/);
    // It runs after both tables have the columns.
    expect(sql.indexOf("update public.actions")).toBeGreaterThan(sql.indexOf("alter table public.application_reminders"));
  });
});

describe("Undo list", () => {
  // undoable_table is redefined in full whenever a table is added. A copy made from an old
  // definition silently drops tables (it happened once: 20261013193755_undoable_tables_fix).
  const dir = `${ROOT}supabase/migrations/`;
  const defs = readdirSync(dir).sort().flatMap((f) => {
    const sql = readFileSync(`${dir}${f}`, "utf8");
    const m = sql.match(/function public\.undoable_table\(p_table text\)[\s\S]*?array\[([\s\S]*?)\]\)/);
    return m ? [{ file: f, tables: [...m[1].matchAll(/'(\w+)'/g)].map((x) => x[1]) }] : [];
  });

  it("the latest definition keeps every table any earlier one had", () => {
    const latest = new Set(defs[defs.length - 1].tables);
    const dropped = [...new Set(defs.flatMap((d) => d.tables))].filter((t) => !latest.has(t));
    expect(dropped).toEqual([]);
  });

  it("includes this slice's tables and the EOD and callback-thread tables from the main checkout", () => {
    const latest = defs[defs.length - 1].tables;
    for (const t of ["application_resumes", "resume_templates", "applications", "application_reminders", "eod_answers", "callback_updates"])
      expect(latest).toContain(t);
  });
});
