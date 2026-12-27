"use client";

import { useState } from "react";
import styles from "@/components/BetaCandidates.module.css";
import { SectionTitle, Tag } from "@/components/ui";
import type { BetaAccounts } from "@/lib/betaAccounts";
import { betaCandidatesApi, CANDIDATE_STATUSES, CANDIDATE_STATUS_LABELS, type BetaCandidate, type BetaCandidateStatus } from "@/lib/betaCandidatesData";
import { betaDayOf } from "@/lib/betaDayOf";
import { fmtDay } from "@/lib/date";
import type { Notice } from "@/lib/people/Notice";
import type { Person } from "@/lib/people/Person";
import { PERSON_STAGE_LABELS, PERSON_STAGE_TONE } from "@/lib/people/PersonStage";
import { statusToMark } from "@/lib/people/statusToMark";

const day = (iso: string | null | undefined) => (iso ? fmtDay(betaDayOf(iso)) : null);

/**
 * A person's candidate record: the status the owner keeps (shown beside the stage the data
 * shows, with a one-tap catch-up when it lags), Invite while they have neither invite nor
 * account, when they were added, the account email that links them, and why they'd be good.
 */
export function PersonCandidateSection({ person, candidate, accounts, onInvite, onNotice }: {
  person: Person;
  candidate: BetaCandidate;
  accounts: BetaAccounts;
  onInvite: () => void;
  onNotice: (n: Notice | null) => void;
}) {
  const [busy, setBusy] = useState(false);

  const run = async (write: Promise<{ status: string; detail?: string }>, failText: string) => {
    setBusy(true);
    onNotice(null);
    const res = await write;
    setBusy(false);
    if (res.status !== "saved") onNotice({ text: res.status === "failed" || !res.detail ? failText : res.detail, ok: false });
  };

  const mark = statusToMark(person);
  const contactEmail = candidate.contact?.trim().toLowerCase() ?? "";
  const suggestion = !candidate.accountEmail && accounts.byEmail[contactEmail] ? contactEmail : null;
  const statusSince = day(candidate.statusChangedAt) ?? (candidate.status === "candidate" ? day(candidate.createdAt) : "Not recorded");

  return (
    <>
      <SectionTitle right={<Tag tone={PERSON_STAGE_TONE[person.stage]}>{PERSON_STAGE_LABELS[person.stage]}</Tag>}>Candidate</SectionTitle>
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
      {mark && (
        <button type="button" className="btn btn-block" disabled={busy} onClick={() => run(betaCandidatesApi.setStatus(candidate.id, mark), "Couldn't change the status.")}>
          Mark {CANDIDATE_STATUS_LABELS[mark]}
        </button>
      )}
      {!person.invite && !person.user && person.stage !== "passed" && (
        <button type="button" className="btn btn-primary btn-block" disabled={busy} onClick={() => (onNotice(null), onInvite())}>
          Invite
        </button>
      )}

      <div className="card pad">
        <dl className={`num ${styles.dates}`} style={{ margin: 0 }}>
          <dt>Added</dt>
          <dd>{day(candidate.createdAt)}</dd>
          <dt>Status since</dt>
          <dd>{statusSince}</dd>
          {candidate.contact && (
            <>
              <dt>Contact</dt>
              <dd>{candidate.contact}</dd>
            </>
          )}
          <dt>Account email</dt>
          <dd>{candidate.accountEmail ?? "Not linked"}</dd>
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
      </div>

      {candidate.notes && (
        <>
          <SectionTitle>Why</SectionTitle>
          <div className="card pad">
            <span className={styles.body}>{candidate.notes}</span>
          </div>
        </>
      )}
    </>
  );
}
