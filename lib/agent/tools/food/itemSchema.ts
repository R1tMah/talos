export const itemSchema = (servingsHelp: string) => ({
  type: "object",
  additionalProperties: false,
  required: ["food", "servings"],
  properties: {
    food: { type: "string", description: "The food as the owner wrote it, e.g. 'guac'." },
    servings: { type: ["number", "null"], description: servingsHelp },
  },
});
