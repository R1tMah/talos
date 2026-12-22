"use client";

import { useMemo, useState } from "react";
import { BetaCandidateRow } from "@/components/BetaCandidateRow";
import styles from "@/components/BetaCandidates.module.css";
import { BetaCandidateSheet } from "@/components/BetaCandidateSheet";
import { BetaFeedbackFeed } from "@/components/BetaFeedbackFeed";
import { ExportButton } from "@/components/ExportButton";
import { IconPlus } from "@/components/Icons";
import { LoadFailed } from "@/components/LoadFailed";
import { PageSkeleton } from "@/components/Skeleton";
import { EmptyState, ScreenHeader, Segmented } from "@/components/ui";
import { CANDIDATE_STATUSES, CANDIDATE_STATUS_LABELS, useBetaCandidates, type BetaCandidateStatus } from "@/lib/betaCandidatesData";
import { betaFeed } from "@/lib/betaFeed";
import { betaLastActivity } from "@/lib/betaLastActivity";
import { betaSummary } from "@/lib/betaSummary";
import { logicalToday } from "@/lib/date";
import { useBetaAccounts } from "@/lib/useBetaAccounts";
import { useIsOwner } from "@/lib/useIsOwner";

type Filter = "all" | BetaCandidateStatus;

/**
 * Settings > Beta candidates (owner only): who is where and what they said. People lists each
 * candidate by latest activity; Feedback is everyone's dated feedback, entries and in-app
 * messages from linked accounts, newest first.
 */
export default function BetaCandidatesPage() {
  const owner = useIsOwner();
  const { data, failed, reload } = useBetaCandidates(owner === true);
  const linked = useMemo(() => (data?.candidates ?? []).flatMap((c) => (c.accountEmail ? [c.accountEmail] : [])), [data]);
  const { accounts, failed: accountsFailed } = useBetaAccounts(owner === true && !!data, linked);
  const [view, setView] = useState<"people" | "feedback">("people");
  const [filter, setFilter] = useState<Filter>("all");
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState<{ text: string; ok: boolean } | null>(null);
  const today = logicalToday();

  const people = useMemo(() => {
    if (!data) return [];
    return data.candidates
      .map((c) => {
        const userId = c.accountEmail ? accounts?.byEmail[c.accountEmail]?.userId : null;
        const inApp = userId ? (accounts?.inApp ?? []).filter((f) => f.userId === userId) : [];
        const feedback = data.entries.filter((e) => e.candidateId === c.id && e.kind === "feedback").length + inApp.length;
        return { candidate: c, feedback, ...betaLastActivity(c, data.entries, inApp) };
      })
      .sort((a, b) => b.sortKey.localeCompare(a.sortKey));
  }, [data, accounts]);
  const feed = useMemo(() => (data ? betaFeed(data.candidates, data.entries, accounts) : []), [data, accounts]);

  if (owner === null) return <PageSkeleton />;
  if (!owner) {
    return (
      <main className="screen">
        <ScreenHeader title="Beta candidates" back="/settings/app" />
        <EmptyState text="This page is only for the owner." />
      </main>
    );
  }

  const shown = filter === "all" ? people : people.filter((p) => p.candidate.status === filter);

  return (
    <main className="screen">
      <ScreenHeader
        title="Beta candidates"
        back="/settings/app"
        right={
          <>
            <ExportButton tab="beta_candidates" />
            <button type="button" className="icon-btn" aria-label="Add a beta candidate" onClick={() => (setNotice(null), setAdding(true))}>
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
          <p className={`num ${styles.summary}`}>{betaSummary(data.candidates, feed.flatMap((d) => d.items.map((x) => x.date)), today)}</p>
          {accountsFailed && <p className={styles.notice} style={{ color: "var(--danger)" }}>Couldn&rsquo;t load accounts, so in-app feedback and sign-up dates are missing.</p>}
          <Segmented value={view} onChange={setView} options={[{ value: "people", label: "People" }, { value: "feedback", label: "Feedback" }]} />

          {view === "feedback" ? (
            <BetaFeedbackFeed days={feed} today={today} />
          ) : (
            <>
              {people.length > 0 && (
                <Segmented
                  scrollable
                  value={filter}
                  onChange={setFilter}
                  options={[
                    { value: "all", label: `All (${people.length})` },
                    ...CANDIDATE_STATUSES.map((s) => ({
                      value: s,
                      label: `${CANDIDATE_STATUS_LABELS[s]} (${people.filter((p) => p.candidate.status === s).length})`,
                    })),
                  ]}
                />
              )}
              {shown.length === 0 ? (
                <div className="card">
                  <EmptyState
                    text={people.length === 0 ? "No beta candidates yet." : `No ${CANDIDATE_STATUS_LABELS[filter as BetaCandidateStatus].toLowerCase()} candidates.`}
                    onAdd={people.length === 0 ? () => setAdding(true) : undefined}
                  />
                </div>
              ) : (
                <div className="card list">
                  {shown.map((p) => (
                    <BetaCandidateRow key={p.candidate.id} candidate={p.candidate} feedback={p.feedback} last={p.last} />
                  ))}
                </div>
              )}
            </>
          )}
        </>
      )}

      {adding && (
        <BetaCandidateSheet
          onClose={() => setAdding(false)}
          onDone={(n) => {
            setAdding(false);
            setNotice(n);
          }}
        />
      )}
    </main>
  );
}
