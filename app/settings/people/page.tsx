"use client";

import { useMemo, useState } from "react";
import { AddPersonSheet } from "@/components/AddPersonSheet";
import styles from "@/components/BetaCandidates.module.css";
import { BetaFeedbackFeed } from "@/components/BetaFeedbackFeed";
import { ExportButton } from "@/components/ExportButton";
import { IconPlus } from "@/components/Icons";
import { LoadFailed } from "@/components/LoadFailed";
import { PersonRow } from "@/components/PersonRow";
import { PageSkeleton } from "@/components/Skeleton";
import { EmptyState, ScreenHeader, Segmented } from "@/components/ui";
import { betaFeed } from "@/lib/betaFeed";
import { logicalToday } from "@/lib/date";
import { PERSON_STAGES, PERSON_STAGE_LABELS, type PersonStage } from "@/lib/people/PersonStage";
import { peopleSummary } from "@/lib/people/peopleSummary";
import { usePeople } from "@/lib/people/usePeople";
import { useIsOwner } from "@/lib/useIsOwner";

type Filter = "all" | PersonStage;

/**
 * Settings > People (owner only): everyone in the beta on one list, a candidate, an invite and
 * an account matched by email, moving Candidate → Invited → Signed up. People lists them by
 * latest activity; Feedback is everyone's dated feedback, newest first.
 */
export default function PeoplePage() {
  const owner = useIsOwner();
  const { data, people, failed, reload } = usePeople(owner === true);
  const [view, setView] = useState<"people" | "feedback">("people");
  const [filter, setFilter] = useState<Filter>("all");
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState<{ text: string; ok: boolean } | null>(null);
  const today = logicalToday();
  const feed = useMemo(() => (data ? betaFeed(data.candidates, data.entries, data.accounts) : []), [data]);

  if (owner === null) return <PageSkeleton />;
  if (!owner) {
    return (
      <main className="screen">
        <ScreenHeader title="People" back="/settings/app" />
        <EmptyState text="This page is only for the owner." />
      </main>
    );
  }

  const all = people ?? [];
  const count = (s: PersonStage) => all.filter((p) => p.stage === s).length;
  const shown = filter === "all" ? all : all.filter((p) => p.stage === filter);

  return (
    <main className="screen">
      <ScreenHeader
        title="People"
        back="/settings/app"
        right={
          <>
            <ExportButton tab="beta_candidates" />
            <button type="button" className="icon-btn" aria-label="Add someone" onClick={() => (setNotice(null), setAdding(true))}>
              <IconPlus />
            </button>
          </>
        }
      />

      {notice && (
        <p role={notice.ok ? "status" : "alert"} className={styles.notice} style={{ color: notice.ok ? "var(--text-2)" : "var(--danger)" }}>
          {notice.text}
        </p>
      )}

      {!data ? (
        failed ? <LoadFailed onRetry={reload} /> : <p className="faint">Loading…</p>
      ) : (
        <>
          <p className={`num ${styles.summary}`}>{peopleSummary(all, feed.flatMap((d) => d.items.map((x) => x.date)), today)}</p>
          <Segmented value={view} onChange={setView} options={[{ value: "people", label: "People" }, { value: "feedback", label: "Feedback" }]} />

          {view === "feedback" ? (
            <BetaFeedbackFeed days={feed} today={today} />
          ) : (
            <>
              {all.length > 0 && (
                <Segmented
                  scrollable
                  value={filter}
                  onChange={setFilter}
                  options={[
                    { value: "all", label: `All (${all.length})` },
                    ...PERSON_STAGES.filter((s) => count(s) > 0 || s === filter).map((s) => ({ value: s, label: `${PERSON_STAGE_LABELS[s]} (${count(s)})` })),
                  ]}
                />
              )}
              {shown.length === 0 ? (
                <div className="card">
                  <EmptyState
                    text={all.length === 0 ? "No one yet." : `No one in ${PERSON_STAGE_LABELS[filter as PersonStage]}.`}
                    onAdd={all.length === 0 ? () => setAdding(true) : undefined}
                  />
                </div>
              ) : (
                <div className="card list">
                  {shown.map((p) => (
                    <PersonRow key={p.key} person={p} />
                  ))}
                </div>
              )}
            </>
          )}
        </>
      )}

      {adding && (
        <AddPersonSheet
          onClose={() => setAdding(false)}
          onChanged={reload}
          onDone={(n) => {
            setAdding(false);
            setNotice(n);
          }}
        />
      )}
    </main>
  );
}
