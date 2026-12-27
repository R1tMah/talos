import type { TimelineCounts } from "./weightTimeline";

const n = (count: number, one: string) => `${count} ${count === 1 ? one : `${one}s`}`;

/** What a closed Timeline week holds: "3 weigh-ins · 1 note · 1 break". Zeros are left out. */
export function timelineCountsText(c: TimelineCounts) {
  return [c.weighIns && n(c.weighIns, "weigh-in"), c.notes && n(c.notes, "note"), c.breaks && n(c.breaks, "break")]
    .filter(Boolean)
    .join(" · ");
}
