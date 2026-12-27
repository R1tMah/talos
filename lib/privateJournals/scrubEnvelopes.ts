import { isEnvelope } from "./isEnvelope";

/**
 * A copy of a server reply with every encrypted string replaced by "(private)": the last guard
 * before anything leaves for a model or an email, so even a path that reads private text by
 * mistake (a custom tool's SQL, say) can't send it on.
 */
export function scrubEnvelopes<T>(value: T): T {
  if (isEnvelope(value)) return "(private)" as T;
  if (Array.isArray(value)) return value.map(scrubEnvelopes) as T;
  if (value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, scrubEnvelopes(v)])) as T;
  }
  return value;
}
