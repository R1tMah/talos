"use client";

import { useLocationAndType } from "@/lib/recruiting/useLocationAndType";

/**
 * Where the job is and what kind it is, when the user gave either. Nothing on a database without
 * opportunity_details yet; a quiet retry when the read fails, since the rest of the page stands without it.
 */
export function LocationAndType({ recordId }: { recordId: string }) {
  const { state, reload } = useLocationAndType(recordId);
  if (state.status === "failed") {
    return (
      <span className="cell-sub">
        Couldn&rsquo;t load location and employment type.{" "}
        <button type="button" className="btn btn-sm btn-ghost" onClick={reload}>
          Try again
        </button>
      </span>
    );
  }
  if (state.status !== "ready") return null;
  const words = [state.details.location, state.details.employmentType].filter(Boolean);
  return words.length ? <span className="cell-sub">{words.join(" · ")}</span> : null;
}
