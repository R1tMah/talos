import { DEFAULT_EXPERIENCE_ROWS } from "@/lib/experiences";
import { liveMatch, liveNames } from "@/lib/ownerLists";
import type { Ctx } from "../Ctx";
import type { Resolved } from "../Resolved";
import type { ToolDef } from "../ToolDef";
import { confidence } from "../confidence";
import { verbatim } from "../verbatim";
import { categoryOptions } from "./categoryOptions";
import { commitExperience } from "./commitExperience";
import { completeOption } from "./completeOption";
import { pendingExperiences } from "./pendingExperiences";
import { pickPending } from "./pickPending";

/** The owner's live Recommendations category it names (any case), or null. */
const expCategory = (v: unknown, ctx: Pick<Ctx, "experienceCategories">) => liveMatch(ctx.experienceCategories ?? DEFAULT_EXPERIENCE_ROWS, v);

export const addExperience: ToolDef = {
  name: "add_experience",
  display: "Recommendation",
  definition: {
    name: "add_experience",
    description:
      "Something recommended to the owner to read, watch, listen to, eat at, try or do: 'add Atomic Habits to books recommended by Sarah', " +
      "'Dave says I should try bouldering', 'Mom recommended the Roth IRA', 'add Kendrick's new album'. Also something they already did that " +
      "isn't on their list ('I did a bouldering class, Dave recommended it'): set completed. Finishing something already on the list is complete_experience. " +
      "Not a reminder, journal entry or spending.",
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["title", "category", "recommended_by", "completed", "confidence"],
      properties: {
        title: { type: "string", description: "The thing itself, copied as the owner wrote it ('Atomic Habits', 'Japan trip')." },
        // The enum is the owner's live list, filled in per message (withOwnerLists).
        category: { type: ["string", "null"], enum: [...liveNames(DEFAULT_EXPERIENCE_ROWS), null], description: "The closest of the owner's categories. Null if none fits." },
        recommended_by: { type: ["string", "null"], description: "Who or what recommended it, copied as written ('Sarah', 'Twitter'). Null if not said." },
        completed: { type: "boolean", description: "True only if the owner says they already did it." },
        confidence,
      },
    },
  },
  async check(input, ctx) {
    const title = verbatim(input.title, ctx.text)?.trim();
    if (!title) return { status: "invalid", detail: "Couldn't tell what the recommendation is." };
    const recommendedBy = verbatim(input.recommended_by, ctx.text)?.trim() || null;
    const completed = input.completed === true;
    const category = expCategory(input.category, ctx);
    // Already on the list and now done: check that one off rather than add a second.
    if (completed) {
      const hit = pickPending(title, await pendingExperiences(ctx.db));
      if (hit.kind === "one") {
        const o = completeOption(hit.item);
        return { status: "ready", ...o, warnings: [] };
      }
    }
    // The categories on offer, so fill can check the card's pick (it has no ctx).
    const resolved: Resolved = { mode: "add", title, category, recommended_by: recommendedBy, completed, category_options: categoryOptions(ctx) };
    if (!category) {
      return { status: "missing", resolved, title: completed ? `Experience: ${title}` : `Recommendation: ${title}`,
        missing: [{ name: "category", label: "Category", type: "select", options: categoryOptions(ctx) }] };
    }
    const fields: [string, string][] = [[completed ? "Done" : "To try", title], ["Category", category]];
    if (recommendedBy) fields.push(["Recommended by", recommendedBy]);
    return { status: "ready", resolved, fields, warnings: [] };
  },
  fill(r, values) {
    const options = Array.isArray(r.category_options) ? (r.category_options as string[]) : liveNames(DEFAULT_EXPERIENCE_ROWS);
    const want = String(values.category ?? "").trim().toLowerCase();
    const category = options.find((c) => c.toLowerCase() === want);
    return category ? { ...r, category } : "Pick a category.";
  },
  commit: commitExperience,
};
