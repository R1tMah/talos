"use client";

/** "Skip for now" in the top bar of both season screens, where Sign out sits on the others. */
export function SeasonSkip({ onSkip }: { onSkip: () => void }) {
  return (
    <button type="button" className="ob-skip" onClick={onSkip}>
      Skip for now
    </button>
  );
}
