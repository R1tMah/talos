"use client";

import Link from "next/link";
import { useCallback } from "react";
import { GroupIcon } from "@/components/GroupIcon";
import { IconChevron } from "@/components/Icons";
import { LoadFailed } from "@/components/LoadFailed";
import { SectionTitle } from "@/components/ui";
import { useDocumentLoad } from "@/lib/documents/useDocumentLoad";
import { loadPrepToolSummaries } from "@/lib/prep/loadPrepToolSummaries";
import type { PrepToolSummary } from "@/lib/prep/PrepToolSummary";
import { prepToolLine } from "@/lib/prep/prepToolLine";
import { TRACKER_INFO } from "@/lib/TRACKER_INFO";
import { ARCHIVABLE, tabLabel } from "@/lib/tabs";
import s from "./prep.module.css";

/**
 * Preparation's sections: one per specialist tool the user has on (LeetCode, the mocks), each a
 * line of counts from the tool's own tables that opens the full tool. Their data stays where it
 * is; the tool's screen is where it's logged and read.
 */
export function PrepToolSections({ tools }: { tools: readonly PrepToolSummary["tool"][] }) {
  const key = tools.join(",");
  const load = useCallback(() => loadPrepToolSummaries(key ? (key.split(",") as PrepToolSummary["tool"][]) : []), [key]);
  const { result, stale, reload } = useDocumentLoad(load);
  const lineOf = (tool: string) => {
    if (!result) return "Loading…";
    if (result.status !== "ready") return null;
    const summary = result.data.find((x) => x.tool === tool);
    return summary ? prepToolLine(summary) : null;
  };

  return (
    <section className={s.section} aria-label="Practice">
      <SectionTitle>Practice</SectionTitle>
      {result?.status === "failed" && <LoadFailed message="Couldn’t load these counts." onRetry={reload} />}
      {stale && <LoadFailed message="Couldn’t refresh these counts; showing what was loaded." onRetry={reload} />}
      <div className="card list">
        {tools.map((tool) => {
          const label = tabLabel(tool);
          const line = lineOf(tool);
          return (
            <Link key={tool} prefetch={false} className="row tracker-row" href={ARCHIVABLE.find((t) => t.key === tool)!.href} aria-label={`Open ${label}`}>
              <span className="tracker-row-icon"><GroupIcon name={TRACKER_INFO[tool].icon} size={20} /></span>
              <span className="row-label tracker-row-text">
                <span>{label}</span>
                {line && <span className="tracker-row-desc">{line}</span>}
              </span>
              <IconChevron />
            </Link>
          );
        })}
      </div>
    </section>
  );
}
