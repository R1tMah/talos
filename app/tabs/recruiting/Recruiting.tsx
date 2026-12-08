"use client";

import { Suspense, useState } from "react";
import { PageSkeleton } from "@/components/Skeleton";
import { Segmented } from "@/components/ui";
import { useArchivedTabs } from "@/lib/archivedTabs";
import { RESUME_TAB } from "@/lib/resumeTab";
import { GROUPS, type GroupTabName } from "@/lib/tabGroups";
import { useGroupTab } from "@/lib/useGroupTab";
import { InterviewsHub } from "../interviews/InterviewsHub";
import { ResumeTab } from "../resume/ResumeTab";
import { ApplicationsScreen } from "./ApplicationsScreen";
import { CallbacksScreen } from "./CallbacksScreen";

/** The switch's name for the Interviews hub (LeetCode, Behavioral, System Design, AI-Assisted). */
export const INTERVIEWS_TAB = "interviews";

/** The two Recruiting tabs that aren't a tab group: the Interviews hub and Resume. */
export type RecruitingSpecial = "interviews" | "resume";

/**
 * Applications, Callbacks, Interviews and Resume on one page, switched at the top. Applications
 * and Callbacks are a tab group (lib/tabGroups.ts); Interviews is the prep hub, whose cards open
 * their own screens (/tabs/interviews?tab=…) and come back here; Resume is the base resume,
 * bullet bank, templates and files (always on), with its own sections in ?section=.
 */
export function Recruiting({ initial, special: startOn }: { initial: GroupTabName<"recruiting"> | null; special?: RecruitingSpecial | null }) {
  const { current, options, pick } = useGroupTab("recruiting", initial);
  const [special, setSpecial] = useState<RecruitingSpecial | null>(startOn ?? null);
  const { archived } = useArchivedTabs();
  // Interviews joins the switch unless every one of its tabs is archived.
  const interviewsShown = special === "interviews" || GROUPS.interviews.some((t) => !archived?.has(t.key));
  const group = options.length ? options : [{ value: current.tab, label: GROUPS.recruiting.find((t) => t.tab === current.tab)!.label }];
  const all = [
    ...group,
    ...(interviewsShown ? [{ value: INTERVIEWS_TAB, label: "Interviews" }] : []),
    { value: RESUME_TAB, label: "Resume" },
  ];

  const choose = (v: string) => {
    if (v === INTERVIEWS_TAB || v === RESUME_TAB) {
      setSpecial(v === INTERVIEWS_TAB ? "interviews" : "resume");
      // Only the tab changes; Resume's own section and template ride along in the URL.
      const q = new URLSearchParams(window.location.search);
      q.set("tab", v);
      if (v !== RESUME_TAB) {
        q.delete("section");
        q.delete("template");
      }
      window.history.replaceState(null, "", `/tabs/recruiting?${q}`);
      return;
    }
    setSpecial(null);
    pick(v);
  };
  const value = special === "interviews" ? INTERVIEWS_TAB : special === "resume" ? RESUME_TAB : current.tab;
  const switcher = <Segmented options={all} value={value} onChange={choose} />;

  if (special === "interviews") return <InterviewsHub switcher={switcher} />;
  if (special === "resume") {
    // ResumeTab reads its section from the URL (useSearchParams), which needs a Suspense boundary.
    return (
      <Suspense fallback={<PageSkeleton />}>
        <ResumeTab switcher={switcher} />
      </Suspense>
    );
  }
  return current.key === "callbacks" ? <CallbacksScreen switcher={switcher} /> : <ApplicationsScreen switcher={switcher} />;
}
