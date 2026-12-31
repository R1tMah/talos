import type { ToolDef } from "../ToolDef";
import { confidence } from "../confidence";
import { verbatim } from "../verbatim";
import { addExperience } from "./addExperience";
import { categoryOptions } from "./categoryOptions";
import { commitExperience } from "./commitExperience";
import { completeOption } from "./completeOption";
import { pendingExperiences } from "./pendingExperiences";
import { pickPending } from "./pickPending";

export const completeExperience: ToolDef = {
  name: "complete_experience",
  display: "Experience",
  definition: {
    name: "complete_experience",
    description:
      "The owner finished or did something from their recommendations list: 'I finished Atomic Habits', 'checked off the Japan trip', " +
      "'watched Severance', 'went to Joe's Pizza finally'. Code matches it to the list.",
    strict: false,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["title", "confidence"],
      properties: {
        title: { type: "string", description: "What they finished, copied as the owner wrote it ('Atomic Habits', 'the Japan trip')." },
        confidence,
      },
    },
  },
  async check(input, ctx) {
    const title = verbatim(input.title, ctx.text)?.trim();
    if (!title) return { status: "invalid", detail: "Couldn't tell what was finished." };
    const hit = pickPending(title, await pendingExperiences(ctx.db));
    if (hit.kind === "one") {
      const o = completeOption(hit.item);
      return { status: "ready", ...o, warnings: [] };
    }
    if (hit.kind === "ambiguous") return { status: "ambiguous", title: "Which one?", options: hit.items.map(completeOption) };
    // Not on the list: offer to log it straight to Experiences.
    return {
      status: "missing",
      resolved: { mode: "add", title, category: null, recommended_by: null, completed: true, category_options: categoryOptions(ctx) },
      title: `"${title}" isn't on your list. Log it as an experience?`,
      missing: [{ name: "category", label: "Category", type: "select", options: categoryOptions(ctx) }],
    };
  },
  fill: (r, values) => addExperience.fill!(r, values),
  commit: commitExperience,
};
