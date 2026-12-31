import type { ItemIn } from "./ItemIn";

export const listOf = (v: unknown) => (Array.isArray(v) ? (v as ItemIn[]) : []);
