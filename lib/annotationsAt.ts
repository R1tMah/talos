import { breakEnd } from "./breaks";
import type { Break, Phase } from "./types";

export type ChartAnnotation = { kind: "phase"; id: string } | { kind: "break"; id: string };

/**
 * Every phase and break that covers any day from `from` to `to`, phases first, each in
 * start order. An ongoing break runs through today.
 */
export function annotationsAt(from: string, to: string, phases: Phase[], breaks: Break[], today: string): ChartAnnotation[] {
  const byStart = <T extends { start: string }>(xs: T[]) => [...xs].sort((a, b) => a.start.localeCompare(b.start));
  return [
    ...byStart(phases.filter((p) => p.start <= to && p.end >= from)).map((p) => ({ kind: "phase" as const, id: p.id })),
    ...byStart(breaks.filter((b) => b.start <= to && breakEnd(b, today) >= from)).map((b) => ({ kind: "break" as const, id: b.id })),
  ];
}
