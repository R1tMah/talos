import Link from "next/link";
import { Tag } from "@/components/ui";
import { CANDIDATE_STATUS_LABELS, type BetaCandidate } from "@/lib/betaCandidatesData";
import { betaDayOf } from "@/lib/betaDayOf";
import { BETA_STATUS_TONE } from "@/lib/betaStatusTone";
import { fmtDay } from "@/lib/date";
import styles from "./BetaCandidates.module.css";

/** One person in Beta candidates' People list: name, status, why (two lines), and when things happened. */
export function BetaCandidateRow({ candidate, feedback, last }: { candidate: BetaCandidate; feedback: number; last: string | null }) {
  const meta = [`Added ${fmtDay(betaDayOf(candidate.createdAt))}`, feedback > 0 && `${feedback} feedback`, last && `last ${fmtDay(last)}`].filter(Boolean).join(" · ");
  return (
    <Link href={`/settings/beta-candidates/${candidate.id}`} className={`row ${styles.person}`}>
      <span className={styles.top}>
        <span className={styles.name}>{candidate.name}</span>
        <Tag tone={BETA_STATUS_TONE[candidate.status]}>{CANDIDATE_STATUS_LABELS[candidate.status]}</Tag>
      </span>
      {candidate.notes && <span className={styles.why}>{candidate.notes}</span>}
      <span className={`num ${styles.meta}`}>{meta}</span>
    </Link>
  );
}
