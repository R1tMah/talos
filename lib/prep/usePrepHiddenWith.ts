"use client";

import { useEffect, useState } from "react";
import type { TabKey } from "../tabs";
import { loadPrepHiddenWith } from "./loadPrepHiddenWith";

/**
 * The tools that come back when Preparation is restored (lib/prep/prepHiddenWith.ts): undefined
 * while reading (or the archive is unknown), null when the read failed, [] when Preparation isn't
 * hidden. Read again whenever the archive changes.
 */
export function usePrepHiddenWith(archived: ReadonlySet<string> | null, owner: boolean | null): TabKey[] | null | undefined {
  const [got, setGot] = useState<{ key: string; tools: TabKey[] | null }>();
  const key = archived ? `${[...archived].sort().join(",")}|${owner}` : null;
  useEffect(() => {
    if (!archived || !key || !archived.has("prep")) return;
    let live = true;
    void loadPrepHiddenWith(archived, owner).then((tools) => live && setGot({ key, tools }));
    return () => {
      live = false;
    };
    // `key` stands for archived and owner.
  }, [key]);
  if (!archived) return undefined;
  if (!archived.has("prep")) return [];
  return got?.key === key ? got.tools : undefined;
}
