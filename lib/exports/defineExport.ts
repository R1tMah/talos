import type { ExportDef } from "./ExportDef";

/** Keeps `key` a literal, so lib/exports/index.ts can derive the key type from the list. */
export const defineExport = <const K extends string>(d: ExportDef<K>) => d;
