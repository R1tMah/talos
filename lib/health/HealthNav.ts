/** What onboarding's top bar does on health setup: Back one of its screens (or out of it), and Skip past it. */
export interface HealthNav {
  back(): void;
  skip(): void;
}
