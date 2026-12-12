/** The usual Mifflin-St Jeor activity multipliers, from desk-bound to hard training twice a day. */
export const ACTIVITY_LEVELS = [
  { key: "sedentary", label: "Sedentary", hint: "desk job, little exercise", factor: 1.2 },
  { key: "light", label: "Light", hint: "exercise 1-3 days a week", factor: 1.375 },
  { key: "moderate", label: "Moderate", hint: "exercise 3-5 days a week", factor: 1.55 },
  { key: "very", label: "Very active", hint: "hard exercise 6-7 days a week", factor: 1.725 },
  { key: "extra", label: "Extra active", hint: "physical job or training twice a day", factor: 1.9 },
] as const;

export type ActivityLevel = (typeof ACTIVITY_LEVELS)[number]["key"];
