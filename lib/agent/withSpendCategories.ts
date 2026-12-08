import type Anthropic from "@anthropic-ai/sdk";
import { liveCategories, type SpendCategoryRow } from "@/lib/spending";

/** The tool list with log_spending's category enum set to the owner's live categories. */
export function withSpendCategories(tools: Anthropic.Tool[], list: SpendCategoryRow[]): Anthropic.Tool[] {
  return tools.map((t) => {
    if (t.name !== "log_spending") return t;
    const props = t.input_schema.properties as Record<string, Record<string, unknown>>;
    return { ...t, input_schema: { ...t.input_schema, properties: { ...props, category: { ...props.category, enum: liveCategories(list) } } } };
  });
}
