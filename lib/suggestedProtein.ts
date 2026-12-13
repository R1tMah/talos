/** A daily protein target in grams: 0.9 g per pound of body weight, the owner's rule of thumb. */
export const suggestedProtein = (weightLb: number) => Math.round(weightLb * 0.9);
