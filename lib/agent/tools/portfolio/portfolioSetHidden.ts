import type { ToolDef } from "../ToolDef";
import { confidence } from "../confidence";
import { PORTFOLIO_LIVE } from "./PORTFOLIO_LIVE";

export const portfolioSetHidden: ToolDef = {
  name: "portfolio_set_hidden",
  display: "Portfolio hide/show",
  definition: {
    name: "portfolio_set_hidden",
    description: "Hide an item from the owner's public portfolio (kept in the data) or show it again, e.g. 'hide the blackjack project from my portfolio'.",
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["file", "match", "hidden", "confidence"],
      properties: {
        file: { type: "string", enum: ["projects", "timeline", "cards"] },
        match: { type: "string", description: "The item's title (or month like 'Feb 2026') as the owner wrote it." },
        hidden: { type: "boolean", description: "true to hide, false to show again." },
        confidence,
      },
    },
  },
  async check(input) {
    const file = ["projects", "timeline", "cards"].includes(String(input.file)) ? (String(input.file) as "projects" | "timeline" | "cards") : null;
    if (!file || typeof input.match !== "string") return { status: "invalid", detail: "Say which portfolio item." };
    const { getContent } = await import("@/lib/portfolio/client");
    const { findOne, keyOf } = await import("@/lib/portfolio/types");
    let name: string;
    try {
      const { items } = await getContent<Record<string, unknown>>(file);
      name = String(items[findOne(items, keyOf(file), input.match)][keyOf(file)]);
    } catch (e) {
      return { status: "invalid", detail: e instanceof Error ? e.message : "Couldn't read the portfolio." };
    }
    const hidden = input.hidden !== false;
    return {
      status: "ready", resolved: { file, match: name, hidden }, fields: [["Item", name], ["Change", hidden ? "Hide" : "Show"]],
      warnings: [`${hidden ? "Hide" : "Show"} “${name}” on your public portfolio?${hidden ? " It stays in the data; you can show it again." : ""} ${PORTFOLIO_LIVE}`],
    };
  },
  async commit(r) {
    const { setHidden } = await import("@/lib/portfolio/ops");
    try {
      await setHidden(r.file as "projects" | "timeline" | "cards", String(r.match), Boolean(r.hidden));
    } catch (e) {
      return { status: "failed", detail: e instanceof Error ? e.message : "The portfolio didn't take it." };
    }
    return { status: "saved", label: `Portfolio: ${r.hidden ? "hid" : "showed"} ${r.match} (live in 1–2 min)`, actionId: null };
  },
};
