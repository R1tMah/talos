/** A daily protein target in grams: 0.8 g per pound of body weight, a common rule of thumb. */
export const suggestedProtein = (weightLb: number) => Math.round(weightLb * 0.8);
