"use client";

import { useState } from "react";

/**
 * Go to date: a native date field limited to the first and last weigh-in, and a Go button.
 * Picking or typing a date only fills the field; Go (or Enter) jumps. The owner didn't want the
 * page to move while they were still choosing.
 */
export function WeightJumpDate({ min, max, onPick }: { min: string; max: string; onPick: (date: string) => void }) {
  const [date, setDate] = useState("");
  const valid = date >= min && date <= max;

  return (
    <form
      className="weight-history-go"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) onPick(date);
      }}
    >
      <label className="weight-history-date">
        <span className="faint">Go to</span>
        <input type="date" min={min} max={max} value={date} aria-label="Go to date" onChange={(e) => setDate(e.target.value)} />
      </label>
      <button type="submit" className="btn btn-sm" disabled={!valid}>
        Go
      </button>
    </form>
  );
}
