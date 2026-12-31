import type { Change } from "@/lib/types";
import { DEFAULT_STATUS_ROWS, statusOf } from "@/lib/applicationStatuses";
import { liveNames } from "@/lib/ownerLists";
import type { Resolved } from "../Resolved";
import type { ToolDef } from "../ToolDef";
import { confidence } from "../confidence";
import { verbatim } from "../verbatim";
import type { AppRow } from "./AppRow";
import { appFields } from "./appFields";
import { appsFor } from "./appsFor";
import { narrowApps } from "./narrowApps";

export const updateApplication: ToolDef = {
  name: "update_application",
  display: "Application update",
  definition: {
    name: "update_application",
    description:
      "A change to an existing application, usually its status, e.g. 'Roblox rejected', 'Stripe moved to OA stage'. " +
      "Not for new applications, and not for logging an OA or interview itself.",
    // Not strict: strict tools share a 16-nullable-field budget. Code re-checks every argument.
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["company", "which", "status", "position", "confidence"],
      properties: {
        company: { type: "string" },
        which: {
          type: ["string", "null"],
          description: "Which of the company's applications, when the owner names its role or team, e.g. 'Google ML rejected' -> 'ML'. Null if not said.",
        },
        status: { type: ["string", "null"], description: "New status, in the owner's word (e.g. 'rejected'). Null if unchanged." },
        position: { type: ["string", "null"], description: "New position, only if the owner is changing it. Null otherwise." },
        confidence,
      },
    },
  },
  async check(input, ctx) {
    const company = String(input.company ?? "").trim();
    const apps = company ? await appsFor(ctx.db, company) : [];
    if (!apps.length) return { status: "invalid", detail: `No application for ${company || "that company"}.` };
    const statuses = ctx.statuses ?? DEFAULT_STATUS_ROWS;
    const status = statusOf(input.status, statuses);
    if (input.status != null && String(input.status).trim() && !status) {
      return { status: "invalid", detail: `"${String(input.status).trim()}" isn't one of your statuses (${liveNames(statuses).join(", ")}). Add it in Applications first.` };
    }
    const position = typeof input.position === "string" && input.position.trim() ? input.position.trim() : null;
    if (!status && !position) return { status: "invalid", detail: "Nothing to change." };
    const toOption = (a: AppRow) => ({
      resolved: {
        id: a.id, company: a.company, applied_date: a.applied_date,
        position: position ?? a.position, status: status ?? a.status, resume_name: a.resume_name,
        before: { position: a.position, status: a.status },
      } as Resolved,
      fields: [["Company", a.company], ...appFields(a), ...(status ? [["New status", status] as [string, string]] : [])] as [string, string][],
    });
    // Several applications at one company (e.g. Google): narrow by the role the owner named, then
    // by status (a "rejected" goes to one that isn't rejected yet). Still several: the owner picks.
    const candidates = narrowApps(apps, verbatim(input.which, ctx.text), status);
    if (candidates.length > 1) return { status: "ambiguous", options: candidates.slice(0, 3).map(toOption) };
    return { status: "ready", ...toOption(candidates[0]), warnings: [] };
  },
  async commit(r) {
    const b = r.before as { position: string; status: string };
    const changes: Change[] = [];
    if (r.status !== b.status) changes.push({ field: "Status", from: b.status, to: String(r.status) });
    if (r.position !== b.position) changes.push({ field: "Position", from: b.position, to: String(r.position) });
    if (!changes.length) return { status: "failed", detail: "Nothing changes." };
    // Edits are always confirmed, whatever the confidence.
    return { status: "confirm", title: `Update ${r.company} application?`, changes, tool: "apply_application_update", resolved: r };
  },
};
