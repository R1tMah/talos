import { num } from "./num";

export const g = (v: unknown) => (Number.isInteger(num(v)) ? String(num(v)) : num(v).toFixed(1));
