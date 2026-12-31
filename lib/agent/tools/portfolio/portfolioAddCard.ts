import type { ToolDef } from "../ToolDef";
import { confidence } from "../confidence";
import { verbatim } from "../verbatim";
import { PORTFOLIO_LIVE } from "./PORTFOLIO_LIVE";
import { droppedNote } from "./droppedNote";
import { ownWords } from "./ownWords";

export const portfolioAddCard: ToolDef = {
  name: "portfolio_add_card",
  display: "Portfolio card",
  definition: {
    name: "portfolio_add_card",
    description:
      "Add an experience or certification card to the owner's public portfolio, e.g. 'add a portfolio card: SWE Intern @ Flexcar, built the fleet dashboard, React, Go'. " +
      "Copy every phrase exactly. Logos are added in the Portfolio tab.",
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["section", "title", "bullets", "skills", "confidence"],
      properties: {
        section: { type: "string", enum: ["experience", "certification"] },
        title: { type: "string", description: "Card title copied exactly, usually 'Role @ Company'." },
        bullets: { type: "array", items: { type: "string" }, description: "What the owner said they did, copied exactly." },
        skills: { type: "array", items: { type: "string" }, description: "Technologies named, copied exactly." },
        confidence,
      },
    },
  },
  async check(input, ctx) {
    const title = verbatim(input.title, ctx.text);
    if (!title?.trim()) return { status: "invalid", detail: "Give the card title exactly as it should appear." };
    const section = input.section === "certification" ? "certification" : "experience";
    const bullets = ownWords(input.bullets, ctx.text);
    const skills = ownWords(input.skills, ctx.text);
    return {
      status: "ready", resolved: { section, title: title.trim(), bullets: bullets.kept, skills: skills.kept },
      fields: [["Card", title.trim()], ["Section", section], ...(bullets.kept.length ? [["Bullets", bullets.kept.join(" · ")] as [string, string]] : [])],
      warnings: [`Add “${title.trim()}” to the top of your public portfolio's ${section === "experience" ? "Experiences" : "Certifications"} (no logo)?${droppedNote([...bullets.dropped, ...skills.dropped])} ${PORTFOLIO_LIVE}`],
    };
  },
  async commit(r) {
    const { addItem } = await import("@/lib/portfolio/ops");
    try {
      await addItem("cards", { section: r.section as "experience" | "certification", title: String(r.title), logo: "", bullets: r.bullets as string[], skills: r.skills as string[] });
    } catch (e) {
      return { status: "failed", detail: e instanceof Error ? e.message : "The portfolio didn't take it." };
    }
    return { status: "saved", label: `Portfolio: added card ${r.title} (live in 1–2 min)`, actionId: null };
  },
};
