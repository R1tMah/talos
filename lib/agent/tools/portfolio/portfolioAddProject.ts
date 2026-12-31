import type { Resolved } from "../Resolved";
import type { ToolDef } from "../ToolDef";
import { confidence } from "../confidence";
import { verbatim } from "../verbatim";
import { PORTFOLIO_LIVE } from "./PORTFOLIO_LIVE";
import { droppedNote } from "./droppedNote";
import { ownWords } from "./ownWords";

export const portfolioAddProject: ToolDef = {
  name: "portfolio_add_project",
  display: "Portfolio project",
  definition: {
    name: "portfolio_add_project",
    description:
      "Add a project to the owner's public portfolio website, e.g. 'add Talos to my portfolio: personal tracking PWA, Next.js, Supabase, Full-Stack'. " +
      "Copy every phrase exactly from the message; never write or improve text.",
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["title", "bullets", "skills", "tags", "date_range", "repo_url", "confidence"],
      properties: {
        title: { type: "string", description: "Project name, copied exactly." },
        bullets: { type: "array", items: { type: "string" }, description: "Descriptions copied exactly from the message; the first is the one-line summary. Empty if none." },
        skills: { type: "array", items: { type: "string" }, description: "Technologies the owner named, copied exactly." },
        tags: { type: "array", items: { type: "string", enum: ["Full-Stack", "ML", "Data Science", "CV", "NLP"] }, description: "Only if the owner named one of these." },
        date_range: { type: ["string", "null"], description: "Dates exactly as written ('Oct 2026 – Nov 2026'). Null if none." },
        repo_url: { type: ["string", "null"], description: "A repo link exactly as written. Null if none." },
        confidence,
      },
    },
  },
  async check(input, ctx) {
    const title = verbatim(input.title, ctx.text);
    if (!title?.trim()) return { status: "invalid", detail: "Name the project exactly as it should appear." };
    const bullets = ownWords(input.bullets, ctx.text);
    const skills = ownWords(input.skills, ctx.text);
    const tags = (Array.isArray(input.tags) ? input.tags : []).filter((t): t is string =>
      typeof t === "string" && ["Full-Stack", "ML", "Data Science", "CV", "NLP"].includes(t) && new RegExp(`\\b${t.replace("-", "[- ]?")}\\b`, "i").test(ctx.text));
    const dateRange = verbatim(input.date_range, ctx.text);
    const url = verbatim(input.repo_url, ctx.text);
    const repoUrl = url && /^https?:\/\//.test(url) ? url : null;
    const resolved: Resolved = { title: title.trim(), bullets: bullets.kept, skills: skills.kept, tags, dateRange, repoUrl };
    const fields: [string, string][] = [["Project", title.trim()]];
    if (bullets.kept.length) fields.push(["Summary", bullets.kept[0]]);
    if (skills.kept.length) fields.push(["Skills", skills.kept.join(", ")]);
    if (tags.length) fields.push(["Tags", tags.join(", ")]);
    return {
      status: "ready", resolved, fields,
      warnings: [`Add “${title.trim()}” to the top of your public portfolio's Projects${skills.kept.length ? ` (${skills.kept.join(", ")})` : ""}?${droppedNote([...bullets.dropped, ...skills.dropped])} ${PORTFOLIO_LIVE}`],
    };
  },
  async commit(r) {
    const { addItem } = await import("@/lib/portfolio/ops");
    try {
      await addItem("projects", {
        title: String(r.title), bullets: r.bullets as string[], skills: r.skills as string[], tags: r.tags as string[],
        dateRange: (r.dateRange as string | null) ?? undefined, repoUrl: (r.repoUrl as string | null) ?? undefined,
      });
    } catch (e) {
      return { status: "failed", detail: e instanceof Error ? e.message : "The portfolio didn't take it." };
    }
    return { status: "saved", label: `Portfolio: added project ${r.title} (live in 1–2 min)`, actionId: null };
  },
};
