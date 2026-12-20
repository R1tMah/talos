// A group's Home card never says "Open": its big number is the first stat that has one, and a
// group with nothing to count names its members instead.
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GroupCard } from "@/components/GroupCard";
import type { GroupCardData } from "@/lib/GroupCardData";
import { groupableCard } from "@/lib/groupableCards";
import type { KeyedRow } from "@/lib/homeCards";
import type { GroupRows } from "@/lib/trackerGroup";

const about = (label: string): KeyedRow<ReactNode>[] => [{ key: "about", label, value: "" }];
const live: Record<string, KeyedRow<ReactNode>[]> = {
  applications: [{ key: "total", label: "Applications", value: 37 }, { key: "statuses", label: "Applications by status", value: "" }],
  callbacks: [{ key: "interviews", label: "Interviews", value: 4 }, { key: "oas", label: "Online assessments", value: 2 }],
  "resume-base": about("Base resume per template"),
  "resume-bank": about("Bullets to pick from"),
  "resume-templates": about("LaTeX templates"),
  "resume-files": about("Files and prompt wording"),
  portfolio: about("Projects on your site"),
  "portfolio-timeline": about("Your timeline"),
};
const data: GroupCardData = {
  rowsOf: (id) => live[id] ?? [],
  titleOf: (id) => groupableCard(id)?.title,
  ownKeys: (id) => (live[id] ?? []).slice(0, 1).map((r) => r.key),
};
const resume = ["resume-base", "resume-bank", "resume-templates", "resume-files"];
const card = (memberIds: string[], rows: GroupRows = {}) =>
  renderToStaticMarkup(createElement(GroupCard, { group: { id: "g", memberIds, rows }, data, title: "Recruiting", icon: null }));
const bigNumber = (html: string) => html.match(/<span class="stat-value[^"]*">(.*?)<\/span>/)?.[1] ?? null;

describe("a group's big number", () => {
  it("Recruiting with Applications leads with the applications count", () => {
    expect(bigNumber(card(["applications", ...resume]))).toMatch(/^37<small>/);
  });

  it("member order leading with Resume still leads with the count", () => {
    expect(bigNumber(card([...resume, "applications", "callbacks"]))).toMatch(/^37<small>/);
  });

  it("a saved order leading with a Resume card still leads with the count", () => {
    const rows = { stats: [{ card: "resume-base", key: "about" }, { card: "applications", key: "total" }, { card: "callbacks", key: "oas" }] };
    const html = card(["applications", "callbacks", ...resume], rows);
    expect(bigNumber(html)).toMatch(/^37<small>/);
    expect(html).toContain("Callbacks: Online assessments");
    expect(html).not.toContain("Base resume per template");
  });

  it("with nothing to count, names its members and never says Open", () => {
    for (const members of [resume, ["portfolio", "portfolio-timeline"]]) {
      const html = card(members);
      expect(bigNumber(html), members[0]).toBeNull();
      expect(html).not.toContain(">Open<");
      for (const m of members) expect(html).toContain(`<span>${groupableCard(m)!.title.replace("&", "&amp;")}</span>`);
    }
  });

  it("more than four members with nothing to count: three names and how many more", () => {
    const html = card([...resume, "portfolio"]);
    expect(html).toContain("Resume Base");
    expect(html).not.toContain("Files &amp; prompt");
    expect(html).toContain("+2 more");
  });
});
