"use client";

import { Disclosure } from "@/components/Disclosure";
import f from "@/components/FoldRows.module.css";
import { IconEyeOff } from "@/components/Icons";
import { namesSummary } from "@/lib/folds/namesSummary";
import type { WatchSource } from "@/lib/watch/data";
import { SourceRows } from "./SourceRows";

/** Watch's hidden sources, folded under the shown ones: the closed row names them, each opens or deletes. */
export function HiddenSources({ sources, busy, onDelete }: {
  sources: Pick<WatchSource, "id" | "title" | "enabled">[];
  busy: boolean;
  onDelete: (id: string) => void;
}) {
  if (!sources.length) return null;
  return (
    <Disclosure icon={<IconEyeOff size={18} />} title="Hidden" label="Hidden"
      summary={namesSummary(sources.map((s) => s.title))}>
      <div className={f.rows}>
        <SourceRows sources={sources} busy={busy} onDelete={onDelete} />
      </div>
    </Disclosure>
  );
}
