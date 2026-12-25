import { describe, expect, it } from "vitest";
import { applicationsImport } from "@/lib/applicationsImport";
import { appliedStatus, DEFAULT_STATUS_ROWS } from "@/lib/applicationStatuses";
import { csvParse } from "@/lib/csvParse";
import { guessImportColumns } from "@/lib/guessImportColumns";
import { importDate } from "@/lib/importDate";
import { importExampleCsv } from "@/lib/importExampleCsv";
import type { ListRow } from "@/lib/ownerLists";
import { readImportText } from "@/lib/readImportText";

describe("csvParse", () => {
  it("reads quoted cells with commas, line breaks and doubled quotes", () => {
    expect(csvParse('a,"b, c","say ""hi""","two\nlines"\n1,2,3,4')).toEqual([
      ["a", "b, c", 'say "hi"', "two\nlines"],
      ["1", "2", "3", "4"],
    ]);
  });
  it("takes CRLF line ends and drops a byte-order mark", () => {
    expect(csvParse("﻿Company,Role\r\nAcme,SWE\r\n")).toEqual([["Company", "Role"], ["Acme", "SWE"]]);
  });
  it("reads cells pasted from a sheet as tab-separated, commas and all", () => {
    expect(csvParse("Company\tRole\nAcme, Inc.\tSWE\n")).toEqual([["Company", "Role"], ["Acme, Inc.", "SWE"]]);
  });
  it("drops blank trailing lines and a sheet's rows of empty cells", () => {
    expect(csvParse("a,b\n1,2\n\n,,\n\r\n")).toEqual([["a", "b"], ["1", "2"]]);
  });
  it("keeps empty cells inside a row, and a last line with no line end", () => {
    expect(csvParse("a,,c\n,2,")).toEqual([["a", "", "c"], ["", "2", ""]]);
  });
  it("keeps a quoted empty cell", () => {
    expect(csvParse('"",x')).toEqual([["", "x"]]);
  });
});

describe("guessImportColumns", () => {
  it("guesses from common header names", () => {
    expect(guessImportColumns(["Company", "Job Title", "Date Applied", "Status", "Posting URL"]))
      .toEqual({ company: 0, position: 1, date: 2, status: 3, link: 4 });
    expect(guessImportColumns(["Employer", "Role", "Applied", "Stage", "Link"]))
      .toEqual({ company: 0, position: 1, date: 2, status: 3, link: 4 });
  });
  it("leaves a field unguessed when no header fits, and guesses each column once", () => {
    expect(guessImportColumns(["Name", "Notes"])).toEqual({ company: null, position: null, date: null, status: null, link: null });
    expect(guessImportColumns(["Date", "Date"]).date).toBe(0);
  });
});

describe("importDate", () => {
  it("reads ISO and US dates as the calendar date written", () => {
    expect(importDate("2026-03-07")).toBe("2026-03-07");
    expect(importDate(" 3/7/2026 ")).toBe("2026-03-07");
    expect(importDate("12/31/2026")).toBe("2026-12-31");
    expect(importDate("2/29/2028")).toBe("2028-02-29");
  });
  it("refuses a day the month doesn't have", () => {
    expect(importDate("2026-02-30")).toBeNull();
    expect(importDate("2/29/2026")).toBeNull();
    expect(importDate("4/31/2026")).toBeNull();
    expect(importDate("2026-13-01")).toBeNull();
    expect(importDate("2026-00-10")).toBeNull();
  });
  it("refuses two-digit years, day-first, words and anything else", () => {
    for (const s of ["3/7/26", "07.03.2026", "31/12/2026", "March 7, 2026", "2026-3-7", "2026/03/07", "yesterday", "", "45678", "2026-03-07T00:00"]) {
      expect(importDate(s), s).toBeNull();
    }
  });
});

describe("readImportText", () => {
  it("splits the header from the rows, header trimmed", () => {
    expect(readImportText(" Company , Role\nAcme,SWE")).toEqual({ header: ["Company", "Role"], rows: [["Acme", "SWE"]] });
  });
  it("refuses over 1 MB", () => {
    const big = "Company\n" + "x".repeat(1024 * 1024);
    expect(readImportText(big)).toEqual({ error: expect.stringMatching(/over 1 MB/) });
  });
  it("takes 5,000 rows and refuses 5,001", () => {
    const rows = (n: number) => "Company\n" + Array.from({ length: n }, (_, i) => `C${i}`).join("\n");
    expect("rows" in readImportText(rows(5000))).toBe(true);
    expect(readImportText(rows(5001))).toEqual({ error: expect.stringMatching(/5,001 rows; at most 5,000/) });
  });
  it("refuses a header with nothing under it", () => {
    expect(readImportText("Company,Role\n\n")).toEqual({ error: expect.stringMatching(/no applications/) });
  });
});

const statuses: ListRow[] = [
  ...DEFAULT_STATUS_ROWS,
  { id: "x", name: "Ghosted", key: null, removed: true },
  { id: "y", name: "Phone Screen", key: null, removed: false },
];
const cols = { company: 0, position: 1, date: 2, status: 3, link: 4 };
const preview = (rows: string[][], existing: string[][] = []) =>
  applicationsImport(rows, cols, statuses, existing.map(([company, position], i) => ({ kind: "application" as const, id: `a${i}`, company, position, link: null })));

describe("applicationsImport", () => {
  it("imports a good row trimmed, blank status meaning Applied", () => {
    const p = preview([[" Acme ", " SWE ", "11/2/2026", "", ""]]);
    expect(p.ok).toEqual([{ line: 2, company: "Acme", position: "SWE", date: "2026-11-02", status: null, link: null, error: null, existing: false, duplicate: null }]);
    expect(p.skipped).toBe(0);
  });
  it("matches a status to the person's own, ignoring case and spaces, as they name it", () => {
    expect(preview([["A", "B", "2026-01-01", "  phone SCREEN ", ""]]).ok[0].status).toBe("Phone Screen");
    expect(preview([["A", "B", "2026-01-01", "rejected", ""]]).ok[0].status).toBe("Rejected");
  });
  it("refuses a status they don't have, or have removed, rather than making one", () => {
    expect(preview([["A", "B", "2026-01-01", "Ghosted", ""]]).rows[0].error).toBe("No status named “Ghosted”");
    expect(preview([["A", "B", "2026-01-01", "Waiting", ""]]).rows[0].error).toBe("No status named “Waiting”");
  });
  it("checks links by the capture rule, as the Add opportunity sheet does", () => {
    expect(preview([["A", "B", "2026-01-01", "", "https://x.example/job"]]).ok[0].link).toBe("https://x.example/job");
    expect(preview([["A", "B", "2026-01-01", "", "HTTP://X.EXAMPLE"]]).ok).toHaveLength(1);
    expect(preview([["A", "B", "2026-01-01", "", "x.example/job"]]).ok[0].link).toBe("https://x.example/job");
    expect(preview([["A", "B", "2026-01-01", "", "ftp://x.example/job"]]).rows[0].error).toMatch(/web address/);
    expect(preview([["A", "B", "2026-01-01", "", "n/a"]]).rows[0].error).toMatch(/web address/);
    expect(preview([["A", "B", "2026-01-01", "", "https://x.example/" + "a".repeat(2048)]]).rows[0].error).toMatch(/2,048/);
  });
  it("skips rows missing a required value or with a bad date, saying why, and counts them", () => {
    const p = preview([
      ["", "SWE", "2026-01-01"],
      ["Acme", "", "2026-01-01"],
      ["Acme", "SWE", ""],
      ["Acme", "SWE", "1/2/26"],
      ["Acme", "SWE"],
      ["Good", "Row", "2026-01-01"],
    ]);
    expect(p.rows.map((r) => r.error)).toEqual([
      "No company", "No position", "No applied date", "Date “1/2/26” isn't YYYY-MM-DD or M/D/YYYY", "No applied date", null,
    ]);
    expect([p.ok.length, p.skipped]).toEqual([1, 5]);
  });
  it("skips a row that repeats an earlier row of the file, any case, naming that row", () => {
    const p = preview([["Acme", "SWE", "2026-01-01"], ["Other", "PM", "2026-01-01"], ["ACME", " swe", "2026-02-01"]]);
    expect(p.rows[2].error).toBe("Repeats row 2");
    expect(p.ok.map((r) => r.line)).toEqual([2, 3]);
  });
  it("marks rows that match a live application, any case, and counts them", () => {
    const p = preview([["acme", "swe", "2026-01-01"], ["New", "Job", "2026-01-01"]], [["Acme", "SWE"]]);
    expect(p.ok.map((r) => r.existing)).toEqual([true, false]);
    expect(p.existing).toBe(1);
  });
  it("doesn't count a bad row as already there", () => {
    expect(preview([["Acme", "SWE", "nope"]], [["Acme", "SWE"]]).existing).toBe(0);
  });
  it("reads only the chosen columns; optional ones can be left out", () => {
    const p = applicationsImport([["2026-01-01", "Acme", "x", "SWE"]], { company: 1, position: 3, date: 0, status: null, link: null }, statuses, []);
    expect(p.ok[0]).toMatchObject({ company: "Acme", position: "SWE", date: "2026-01-01", status: null, link: null });
  });
  it("flags a row that may already be there without dropping it: the same link, or a to-apply item", () => {
    const candidates = [
      { kind: "application" as const, id: "a1", company: "Lakeside School District", position: "Grade 3 Teacher", link: "https://jobs.example.org/posting/88" },
      { kind: "reminder" as const, id: "r1", company: "City Hospital", position: "Registered Nurse", link: null },
    ];
    const p = applicationsImport([
      ["Lakeside Schools", "Teacher", "2026-01-01", "", "http://www.jobs.example.org/posting/88/"],
      ["city hospital", "registered  nurse", "2026-01-01"],
      ["Corner Market", "Cashier", "2026-01-01"],
    ], cols, statuses, candidates);
    expect(p.ok).toHaveLength(3);
    expect(p.ok.map((r) => r.duplicate && [r.duplicate.id, r.duplicate.strength])).toEqual([["a1", "exact"], ["r1", "possible"], null]);
    expect(p.existing).toBe(0);
  });
});

describe("the import sheet's example file", () => {
  const run = (statuses: ListRow[]) => {
    const t = readImportText(importExampleCsv(appliedStatus(statuses)));
    if (!("header" in t)) throw new Error(t.error);
    const cols = guessImportColumns(t.header);
    return { cols, preview: applicationsImport(t.rows, cols, statuses, []) };
  };

  it("maps every column from its header and imports every row, a bare link with https://", () => {
    const { cols, preview } = run(DEFAULT_STATUS_ROWS);
    expect(cols).toEqual({ company: 0, position: 1, date: 2, status: 3, link: 4 });
    expect(preview.rows.map((r) => r.error)).toEqual([null, null, null]);
    expect(preview.ok[2].link).toBe("https://jobs.northwind.example.com/analyst");
    expect(preview.ok[1].date).toBe("2026-11-05");
  });

  it("still imports when the person has renamed Applied, even to a name with a comma", () => {
    const renamed = DEFAULT_STATUS_ROWS.map((r) => (r.key === "applied" ? { ...r, name: "Sent, waiting" } : r));
    const { preview } = run(renamed);
    expect(preview.rows.map((r) => r.error)).toEqual([null, null, null]);
    expect(preview.ok[0].status).toBe("Sent, waiting");
  });
});
