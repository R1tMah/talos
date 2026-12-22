import { PROTEIN_GRAMS_PER_POUND } from "./PROTEIN_GRAMS_PER_POUND";

/** A daily protein target based on the owner's rule of thumb. */
export const suggestedProtein = (weightLb: number) => Math.round(weightLb * PROTEIN_GRAMS_PER_POUND);
