// The dashboard cards that can join a custom group: each has a screen the group page can host.
// Site cards (Portfolio) open another site, so they stay out.
export const GROUPABLE_CARDS = [
  { id: "weight", title: "Weight" },
  { id: "nutrition", title: "Nutrition" },
  { id: "runs", title: "Runs" },
  { id: "recruiting", title: "Recruiting" },
  { id: "interviews", title: "Interviews" },
  { id: "journals", title: "Journals" },
  { id: "experiences", title: "Recommendations" },
  { id: "chess", title: "Chess" },
  { id: "learning", title: "Learning" },
  { id: "reminders", title: "Long-Term Reminders" },
  { id: "letters", title: "Future Letters" },
] as const;

export const groupableCard = (id: string) => GROUPABLE_CARDS.find((c) => c.id === id);
