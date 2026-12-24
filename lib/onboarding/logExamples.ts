import { intentTabs } from "./intentTabs";

// A first message for each tab, shown as a tap-to-fill chip on the first-log step.
const EXAMPLES: Record<string, string> = {
  weight: "168.4 this morning",
  nutrition: "2 eggs and toast with butter",
  lifts: "bench 3x5 at 185",
  leetcode: "did Two Sum, easy, 12 min",
  runs: "ran 3 miles in 27 minutes",
  applications: "applied to Stripe, account manager",
  callbacks: "phone screen with Datadog",
  journal: "work: shipped the login fix",
  personal: "personal: good day, long walk after dinner",
  content: "content idea: what I learned from 100 days of logging",
  spending: "spent $14 on lunch",
  subscriptions: "Spotify $11.99 a month",
  experiences: "try the ramen place on 5th",
  reminders: "remind me to stretch at 9pm",
};

/**
 * Up to three examples: first for what the answers to "What brings you here?" turn on (Weight
 * for "Get in shape", Applications for "Get a job"), then for the picked tabs in their order,
 * then Weight's and Nutrition's to fill.
 */
export function logExamples(tabs: string[], intents: readonly string[] = []): string[] {
  const keys = [...new Set([...intentTabs(intents), ...tabs, "weight", "nutrition"])];
  return keys.flatMap((k) => (EXAMPLES[k] ? [EXAMPLES[k]] : [])).slice(0, 3);
}
