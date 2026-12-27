import { BetaEntryComposer } from "@/components/BetaEntryComposer";
import { BetaTimeline } from "@/components/BetaTimeline";
import { SectionTitle } from "@/components/ui";
import type { BetaDay } from "@/lib/betaGroupByDay";
import type { BetaEvent } from "@/lib/betaTimeline";
import type { BetaCandidate } from "@/lib/betaCandidatesData";

/** A candidate's composer for today's feedback, then everything that happened with them, newest first. */
export function PersonTimelineSection({ candidate, days, today, onError }: {
  candidate: BetaCandidate;
  days: BetaDay<BetaEvent>[];
  today: string;
  onError: (text: string) => void;
}) {
  return (
    <>
      <SectionTitle>Feedback</SectionTitle>
      <BetaEntryComposer key={candidate.id} candidateId={candidate.id} name={candidate.name} />
      <SectionTitle>Timeline</SectionTitle>
      <BetaTimeline days={days} today={today} onError={onError} />
    </>
  );
}
