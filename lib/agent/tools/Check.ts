import type { MissingField } from "../cards";
import type { Resolved } from "./Resolved";

export type Check =
  | { status: "ready"; resolved: Resolved; fields: [string, string][]; warnings: string[] }
  | { status: "missing"; resolved: Resolved; title: string; missing: MissingField[] }
  | { status: "ambiguous"; options: { resolved: Resolved; fields: [string, string][] }[]; title?: string }
  | { status: "invalid"; detail: string };
