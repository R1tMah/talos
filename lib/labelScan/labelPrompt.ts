// The request the label route makes. Kept apart from the route so its test can check the
// shape without an HTTP call.

export const LABEL_MODEL = "claude-haiku-5-5";

/** Structured output: the model can only answer in this shape. checkLabelReply still checks it. */
export const LABEL_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["is_label", "name", "serving_size", "calories", "protein_g", "carbs_g", "fat_g"],
  properties: {
    is_label: { type: "boolean", description: "True only if a nutrition facts label is readable in the photo." },
    name: { type: "string", description: "The product's name from the packaging, or a short plain guess. Empty if nothing shows it." },
    serving_size: { type: "string", description: "The serving size exactly as printed, such as \"1 bar (68 g)\". Empty if not a label." },
    calories: { anyOf: [{ type: "number" }, { type: "null" }], description: "Calories per serving. Null if not a label." },
    carbs_g: { anyOf: [{ type: "number" }, { type: "null" }], description: "Total carbohydrate grams per serving. Null if unavailable." },
    fat_g: { anyOf: [{ type: "number" }, { type: "null" }], description: "Total fat grams per serving. Null if unavailable." },
    protein_g: { anyOf: [{ type: "number" }, { type: "null" }], description: "Protein grams per serving. Null if not a label." },
  },
} as const;

export const LABEL_PROMPT =
  "Read the nutrition facts label in this photo. Give the values for ONE serving: if the label has both " +
  "per-serving and per-container (or per-package) columns, use the per-serving column. Copy numbers as " +
  "printed; for \"less than 1 g\" give 0.5. Don't estimate values that aren't printed. If there is no " +
  "nutrition label, or it can't be read clearly enough to be sure of the calories and protein, set " +
  "is_label to false.";
