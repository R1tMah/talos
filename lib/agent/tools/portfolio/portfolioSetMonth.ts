import type { ToolDef } from "../ToolDef";
import { confidence } from "../confidence";
import { verbatim } from "../verbatim";
import { PORTFOLIO_LIVE } from "./PORTFOLIO_LIVE";
import { droppedNote } from "./droppedNote";
import { monthLabelFrom } from "./monthLabelFrom";
import { ownWords } from "./ownWords";

export const portfolioSetMonth: ToolDef = {
  name: "portfolio_set_timeline_month",
  display: "Portfolio timeline",
  definition: {
    name: "portfolio_set_timeline_month",
    description:
      "Set one month on the owner's public portfolio timeline, e.g. 'portfolio timeline Oct 2026: SWE Intern at Flexcar'. " +
      "One call per month (a Jun–Aug internship is three calls). Copy every entry exactly.",
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["month_text", "employer", "courses", "certs", "projects", "confidence"],
      properties: {
        month_text: { type: "string", description: "The month exactly as written ('Oct 2026', 'february')." },
        employer: { type: "array", items: { type: "string" }, description: "Jobs or roles that month, copied exactly." },
        courses: { type: "array", items: { type: "string" }, description: "Classes that month, copied exactly." },
        certs: { type: "array", items: { type: "string" }, description: "Certifications that month, copied exactly." },
        projects: { type: "array", items: { type: "string" }, description: "Project names that month, copied exactly." },
        confidence,
      },
    },
  },
  async check(input, ctx) {
    const monthLabel = monthLabelFrom(verbatim(input.month_text, ctx.text), ctx.today);
    if (!monthLabel) return { status: "invalid", detail: "Name the month (like Oct 2026)." };
    const lists = Object.fromEntries((["employer", "courses", "certs", "projects"] as const).map((k) => [k, ownWords(input[k], ctx.text)]));
    const kept = Object.fromEntries(Object.entries(lists).map(([k, v]) => [k, v.kept]));
    const dropped = Object.values(lists).flatMap((v) => v.dropped);
    if (!Object.values(kept).some((v) => v.length)) return { status: "invalid", detail: `Nothing to put on ${monthLabel}.${droppedNote(dropped)}` };
    // Setting a month replaces what's there: say so when it already has entries.
    let replaces = "";
    try {
      const { getContent } = await import("@/lib/portfolio/client");
      const { items } = await getContent<{ monthLabel: string }>("timeline");
      if (items.some((m) => m.monthLabel === monthLabel)) replaces = ` This replaces what's on ${monthLabel} now.`;
    } catch {
      // Unreachable now; the save will report it.
    }
    const entries = Object.values(kept).flat();
    return {
      status: "ready", resolved: { monthLabel, ...kept }, fields: [["Month", monthLabel], ["Entries", entries.join(", ")]],
      warnings: [`Set ${monthLabel} on your public portfolio timeline to: ${entries.join(", ")}?${replaces}${droppedNote(dropped)} ${PORTFOLIO_LIVE}`],
    };
  },
  async commit(r) {
    const { setMonth } = await import("@/lib/portfolio/ops");
    try {
      await setMonth({
        monthLabel: String(r.monthLabel), employer: r.employer as string[], courses: r.courses as string[],
        certs: r.certs as string[], projects: r.projects as string[],
      });
    } catch (e) {
      return { status: "failed", detail: e instanceof Error ? e.message : "The portfolio didn't take it." };
    }
    return { status: "saved", label: `Portfolio: timeline ${r.monthLabel} set (live in 1–2 min)`, actionId: null };
  },
};
