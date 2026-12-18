import type { HOME_CARDS } from "../homeCards";

/** Every Home card with stats of its own. Seasons isn't one: onboarding shows its season apart (components/onboarding/OnboardingSeason.tsx). */
export type ExampleCard = Exclude<(typeof HOME_CARDS)[number]["key"], "longterm">;
