/** A weight in pounds, to 0.1 lb: TALOS keeps every weight in lb. */
export const toLb = (value: number, unit: "lb" | "kg") => (unit === "kg" ? Math.round((value / 0.45359237) * 10) / 10 : value);
