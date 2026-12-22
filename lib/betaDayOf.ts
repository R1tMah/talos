import { logicalToday } from "./date";

/** The day a timestamp falls on, by the 4am rule on this device's clock. */
export const betaDayOf = (iso: string) => logicalToday(new Date(iso));
