import Link from "next/link";
import { InviteShareButton } from "@/components/InviteShareButton";
import { Tag } from "@/components/ui";
import type { Person } from "@/lib/people/Person";
import { PERSON_STAGE_LABELS, PERSON_STAGE_TONE } from "@/lib/people/PersonStage";
import { personHref } from "@/lib/people/personHref";
import { personRowMeta } from "@/lib/people/personRowMeta";
import styles from "./BetaCandidates.module.css";

/**
 * One person in People: name, stage, why (before they're invited), and the facts for their
 * stage. An unused invite keeps Share link in the row, the one action worth a tap from the list;
 * the rest live on their page, so the row stays readable on a phone.
 */
export function PersonRow({ person }: { person: Person }) {
  const inner = !!person.invite && !person.invite.used_at && !person.user;
  const link = (
    <Link href={personHref(person)} className={inner ? styles.person : `row ${styles.person}`}>
      <span className={styles.top}>
        <span className={styles.name}>
          {person.name}
          {person.self && " (you)"}
        </span>
        <Tag tone={PERSON_STAGE_TONE[person.stage]}>{PERSON_STAGE_LABELS[person.stage]}</Tag>
      </span>
      {person.stage === "candidate" && person.candidate?.notes && <span className={styles.why}>{person.candidate.notes}</span>}
      <span className={`num ${styles.meta}`}>
        {personRowMeta(person)}
        {person.aiOff && <span className={styles.flag}> · AI off</span>}
      </span>
    </Link>
  );
  if (!inner) return link;
  return (
    <div className={`row ${styles.personRow}`}>
      {link}
      <InviteShareButton code={person.invite!.code} email={person.invite!.email} />
    </div>
  );
}
