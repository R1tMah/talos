"use client";

import { useParams, useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import styles from "@/components/BetaCandidates.module.css";
import { BetaCandidateSheet } from "@/components/BetaCandidateSheet";
import { BetaEntryComposer } from "@/components/BetaEntryComposer";
import { BetaTimeline } from "@/components/BetaTimeline";
import { InviteCandidateSheet } from "@/components/InviteCandidateSheet";
import { LoadFailed } from "@/components/LoadFailed";
import { PageSkeleton } from "@/components/Skeleton";
import { EmptyState, ScreenHeader, SectionTitle } from "@/components/ui";
import {
  betaCandidatesApi,
  CANDIDATE_STATUSES,
  CANDIDATE_STATUS_LABELS,
  useBetaCandidates,
  type BetaCandidateStatus,
} from "@/lib/betaCandidatesData";
import { betaDayOf } from "@/lib/betaDayOf";
import { betaTimeline } from "@/lib/betaTimeline";
import { fmtDay, logicalToday } from "@/lib/date";
import { useBetaAccounts } from "@/lib/useBetaAccounts";
import { useIsOwner } from "@/lib/useIsOwner";

const LIST = "/settings/beta-candidates";

const day = (iso: string | null | undefined) => (iso ? fmtDay(betaDayOf(iso)) : null);

/**
 * One beta candidate: status, the dates TALOS knows (added, status since, and from their linked
 * account invited, joined, last active), why they'd be good, a composer for today's feedback,
 * and their timeline.
 */
export default function BetaCandidatePage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const owner = useIsOwner();
  const { data, failed, reload } = useBetaCandidates(owner === true);
  const candidate = data?.candidates.find((c) => c.id === id) ?? null;
  const { accounts, failed: accountsFailed } = useBetaAccounts(owner === true && !!data, candidate?.accountEmail ? [candidate.accountEmail] : []);
  const [editing, setEditing] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; ok: boolean } | null>(null);
  const today = logicalToday();

  const account = candidate?.accountEmail ? accounts?.byEmail[candidate.accountEmail] ?? null : null;
  const days = useMemo(
    () => (candidate && data ? betaTimeline(candidate, data.entries, account, accounts?.inApp ?? []) : []),
    [candidate, data, account, accounts],
  );

  if (owner === null || (owner && !data && !failed)) return <PageSkeleton />;
  if (!owner) {
    return (
      <main className="screen">
        <ScreenHeader title="Beta candidate" back={LIST} />
        <EmptyState text="This page is only for the owner." />
      </main>
    );
  }
  if (!data) {
    return (
      <main className="screen">
        <ScreenHeader title="Beta candidate" back={LIST} />
        <LoadFailed onRetry={reload} />
      </main>
    );
  }
  if (!candidate) {
    return (
      <main className="screen">
        <ScreenHeader title="Beta candidate" back={LIST} />
        <div className="card"><EmptyState text="This candidate was removed or doesn't exist." /></div>
      </main>
    );
  }

  const run = async (write: Promise<{ status: string; detail?: string }>, failText: string) => {
    setBusy(true);
    setNotice(null);
    const res = await write;
    setBusy(false);
    if (res.status !== "saved") setNotice({ text: res.status === "failed" || !res.detail ? failText : res.detail, ok: false });
  };

  const contactEmail = candidate.contact?.trim().toLowerCase() ?? "";
  const suggestion = !candidate.accountEmail && accounts?.byEmail[contactEmail] ? contactEmail : null;
  const notLinked = "Not linked";
  const statusSince = day(candidate.statusChangedAt) ?? (candidate.status === "candidate" ? day(candidate.createdAt) : "Not recorded");

  return (
    <main className="screen">
      <ScreenHeader
        title={candidate.name}
        back={LIST}
        right={
          <button type="button" className="btn btn-sm" onClick={() => (setNotice(null), setEditing(true))}>
            Edit
          </button>
        }
      />

      {notice && (
        <p role={notice.ok ? "status" : "alert"} className={styles.notice} style={{ color: notice.ok ? "var(--text-2)" : "var(--danger)" }}>
          {notice.text}
        </p>
      )}

      <label className="field">
        <span className="label">Status</span>
        <select
          className="input"
          value={candidate.status}
          disabled={busy}
          onChange={(e) => run(betaCandidatesApi.setStatus(candidate.id, e.target.value as BetaCandidateStatus), "Couldn't change the status.")}
        >
          {CANDIDATE_STATUSES.map((s) => (
            <option key={s} value={s}>{CANDIDATE_STATUS_LABELS[s]}</option>
          ))}
        </select>
      </label>
      {candidate.status === "candidate" && (
        <button type="button" className="btn btn-primary btn-block" disabled={busy} onClick={() => (setNotice(null), setInviting(true))}>
          Invite
        </button>
      )}

      <div className="card pad">
        <dl className={`num ${styles.dates}`} style={{ margin: 0 }}>
          <dt>Added</dt>
          <dd>{day(candidate.createdAt)}</dd>
          <dt>Status since</dt>
          <dd>{statusSince}</dd>
          <dt>Account</dt>
          <dd>{candidate.accountEmail ?? notLinked}</dd>
          <dt>Invited</dt>
          <dd>{candidate.accountEmail ? day(account?.invitedAt) ?? "No invite" : notLinked}</dd>
          <dt>Joined</dt>
          <dd>{candidate.accountEmail ? day(account?.joinedAt) ?? "Not yet" : notLinked}</dd>
          <dt>Last active</dt>
          <dd>{candidate.accountEmail ? day(account?.lastActiveAt) ?? "Never" : notLinked}</dd>
        </dl>
        {suggestion && (
          <button
            type="button"
            className="btn btn-sm"
            style={{ marginTop: "var(--s-3)" }}
            disabled={busy}
            onClick={() => run(betaCandidatesApi.setAccount(candidate.id, suggestion), `Couldn't link ${suggestion}.`)}
          >
            Link {suggestion}
          </button>
        )}
        {accountsFailed && <p className={styles.meta} style={{ color: "var(--danger)", margin: "var(--s-2) 0 0" }}>Couldn&rsquo;t load account dates.</p>}
      </div>

      {candidate.notes && (
        <>
          <SectionTitle>Why</SectionTitle>
          <div className="card pad">
            <span className={styles.body}>{candidate.notes}</span>
          </div>
        </>
      )}

      <BetaEntryComposer key={candidate.id} candidateId={candidate.id} name={candidate.name} />

      <SectionTitle>Timeline</SectionTitle>
      <BetaTimeline days={days} today={today} onError={(text) => setNotice({ text, ok: false })} />

      {inviting && <InviteCandidateSheet candidate={candidate} onClose={() => setInviting(false)} />}

      {editing && (
        <BetaCandidateSheet
          candidate={candidate}
          onClose={() => setEditing(false)}
          onDone={(n, removed) => {
            setEditing(false);
            if (removed) return router.push(LIST);
            setNotice(n);
          }}
        />
      )}
    </main>
  );
}
