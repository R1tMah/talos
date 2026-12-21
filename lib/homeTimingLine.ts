/** The one console line Home's timing diagnostic prints (lib/useHomeTiming.ts). */
export function homeTimingLine({ firstCards, fresh, seeded, warm }: { firstCards: number; fresh: number; seeded: boolean; warm: boolean }): string {
  const ms = (n: number) => `${Math.round(n)} ms`;
  return `[home] first cards ${ms(firstCards)}, fresh ${ms(fresh)}, seeded: ${seeded ? "yes" : "no"}, cache: ${warm ? "warm" : "cold"}`;
}
