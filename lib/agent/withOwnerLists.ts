import type Anthropic from "@anthropic-ai/sdk";
import { DEFAULT_EXPERIENCE_ROWS } from "@/lib/experiences";
import { liveNames } from "@/lib/ownerLists";
import { DEFAULT_CATEGORY_ROWS } from "@/lib/spending";
import type { Ctx } from "./tools";

/** The tool list with the category enums set to the owner's live lists: log_spending's spending categories, add_experience's Recommendations categories. */
export function withOwnerLists(tools: Anthropic.Tool[], ctx: Pick<Ctx, "spendCategories" | "experienceCategories">): Anthropic.Tool[] {
  const enums: Record<string, (string | null)[]> = {
    log_spending: liveNames(ctx.spendCategories ?? DEFAULT_CATEGORY_ROWS),
    // Null: none fits, and the card asks.
    add_experience: [...liveNames(ctx.experienceCategories ?? DEFAULT_EXPERIENCE_ROWS), null],
  };
  return tools.map((t) => {
    const e = enums[t.name];
    if (!e) return t;
    const props = t.input_schema.properties as Record<string, Record<string, unknown>>;
    return { ...t, input_schema: { ...t.input_schema, properties: { ...props, category: { ...props.category, enum: e } } } };
  });
}
