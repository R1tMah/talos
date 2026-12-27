"use client";

import { useParams, useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import styles from "@/components/BetaCandidates.module.css";
import { BetaCandidateSheet } from "@/components/BetaCandidateSheet";
import { InviteCandidateSheet } from "@/components/InviteCandidateSheet";
import { LoadFailed } from "@/components/LoadFailed";
import { PersonAccountSection } from "@/components/PersonAccountSection";
import { PersonActivitySection } from "@/components/PersonActivitySection";
import { PersonAddNotes } from "@/components/PersonAddNotes";
import { PersonCandidateSection } from "@/components/PersonCandidateSection";
import { PersonInviteSection } from "@/components/PersonInviteSection";
import { PersonTimelineSection } from "@/components/PersonTimelineSection";
import { PageSkeleton } from "@/components/Skeleton";
import { EmptyState, ScreenHeader } from "@/components/ui";
import { betaTimeline } from "@/lib/betaTimeline";
import { logicalToday } from "@/lib/date";
import { findPerson } from "@/lib/people/findPerson";
import type { Notice } from "@/lib/people/Notice";
import { stageStatus } from "@/lib/people/stageStatus";
import { usePeople } from "@/lib/people/usePeople";
import { useIsOwner } from "@/lib/useIsOwner";

const LIST = "/settings/people";

/**
 * One person in People, with a section for each record they have: their candidate notes and
 * timeline, their invite, how much they use TALOS, their account and its controls. The route's key is a candidate id,
 * else an email (or a user id for an account with none), so someone without a candidate record
 * still has a page; "Add notes" makes them one.
 */
export default function PersonPage() {
  const { key } = useParams<{ key: string }>();
  const router = useRouter();
  const owner = useIsOwner();
  const { data, people, failed, reload } = usePeople(owner === true);
  const person = people ? findPerson(people, key) : null;
  const [sheet, setSheet] = useState<"edit" | "invite" | "notes" | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const today = logicalToday();

  const days = useMemo(() => {
    const c = person?.candidate;
    if (!c || !data) return [];
    return betaTimeline(c, data.entries, c.accountEmail ? data.accounts.byEmail[c.accountEmail.toLowerCase()] ?? null : null, data.accounts.inApp);
  }, [person, data]);

  const shell = (body: React.ReactNode) => (
    <main className="screen">
      <ScreenHeader title="Person" back={LIST} />
      {body}
    </main>
  );
  if (owner === null || (owner && !data && !failed)) return <PageSkeleton />;
  if (!owner) return shell(<EmptyState text="This page is only for the owner." />);
  if (!data) return shell(<LoadFailed onRetry={reload} />);
  if (!person) return shell(<div className="card"><EmptyState text="This person was removed or doesn't exist." /></div>);
  const c = person.candidate;

  return (
    <main className="screen">
      <ScreenHeader
        title={person.self ? `${person.name} (you)` : person.name}
        back={LIST}
        right={
          c && (
            <button type="button" className="btn btn-sm" onClick={() => (setNotice(null), setSheet("edit"))}>
              Edit
            </button>
          )
        }
      />

      {notice && (
        <p role={notice.ok ? "status" : "alert"} className={styles.notice} style={{ color: notice.ok ? "var(--text-2)" : "var(--danger)" }}>
          {notice.text}
        </p>
      )}

      {c ? (
        <PersonCandidateSection person={person} candidate={c} accounts={data.accounts} onInvite={() => setSheet("invite")} onNotice={setNotice} />
      ) : (
        person.email && <PersonAddNotes onAdd={() => (setNotice(null), setSheet("notes"))} />
      )}
      {person.invite && <PersonInviteSection invite={person.invite} onChanged={reload} onNotice={setNotice} />}
      {person.user && <PersonActivitySection rows={person.activity} today={today} />}
      {person.user && <PersonAccountSection user={person.user} self={person.self} onChanged={reload} onNotice={setNotice} />}
      {c && <PersonTimelineSection candidate={c} days={days} today={today} onError={(text) => setNotice({ text, ok: false })} />}

      {sheet === "invite" && c && (
        <InviteCandidateSheet
          candidate={c}
          onClose={() => {
            setSheet(null);
            reload();
          }}
        />
      )}
      {sheet === "notes" && person.email && (
        <BetaCandidateSheet
          newFor={{ email: person.email, status: stageStatus(person.stage) }}
          onClose={() => setSheet(null)}
          onDone={(n) => {
            setSheet(null);
            setNotice(n);
          }}
        />
      )}
      {sheet === "edit" && c && (
        <BetaCandidateSheet
          candidate={c}
          onClose={() => setSheet(null)}
          onDone={(n, removed) => {
            setSheet(null);
            if (removed) return router.push(LIST);
            setNotice(n);
          }}
        />
      )}
    </main>
  );
}
