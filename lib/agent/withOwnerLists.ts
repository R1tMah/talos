import type Anthropic from "@anthropic-ai/sdk";
import { DEFAULT_EXPERIENCE_ROWS } from "@/lib/experiences";
import { liveNames } from "@/lib/ownerLists";
import { DEFAULT_CATEGORY_ROWS } from "@/lib/spending";
import type { Ctx } from "./tools";

/** The tool list with the category and custom journal enums set to the user's live lists. */
export function withOwnerLists(tools: Anthropic.Tool[], ctx: Pick<Ctx, "spendCategories" | "experienceCategories" | "customJournals">): Anthropic.Tool[] {
  const customNames = (ctx.customJournals ?? []).map((j) => j.name);
  const enums: Record<string, (string | null)[]> = {
    log_spending: liveNames(ctx.spendCategories ?? DEFAULT_CATEGORY_ROWS),
    // Null: none fits, and the card asks.
    add_experience: [...liveNames(ctx.experienceCategories ?? DEFAULT_EXPERIENCE_ROWS), null],
  };
  return tools.map((t) => {
    if (t.name === "add_note" && customNames.length) {
      const props = t.input_schema.properties as Record<string, Record<string, unknown>>;
      const kind = props.kind ?? {};
      return {
        ...t,
        input_schema: {
          ...t.input_schema,
          properties: {
            ...props,
            kind: {
              ...kind,
              enum: ["content", "journal", "personal", "talos", ...customNames],
              description: `${String(kind.description ?? "")} Custom journals: ${customNames.join(", ")}.`,
            },
          },
        },
      };
    }
    const e = enums[t.name];
    if (!e) return t;
    const props = t.input_schema.properties as Record<string, Record<string, unknown>>;
    return { ...t, input_schema: { ...t.input_schema, properties: { ...props, category: { ...props.category, enum: e } } } };
  });
}
