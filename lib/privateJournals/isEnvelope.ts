import { ENVELOPE_PREFIX } from "./ENVELOPE_PREFIX";

/** Encrypted journal or Season text: never shown, emailed or sent to a model as it is. */
export const isEnvelope = (v: unknown): v is string => typeof v === "string" && v.startsWith(ENVELOPE_PREFIX);
