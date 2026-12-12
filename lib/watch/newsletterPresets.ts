/**
 * The newsletters Watch can read: lib/watch/newsletter.ts parses Morning Brew–style issue
 * pages, so the add form offers these instead of any URL. Tech Brew has no markets numbers.
 */
export const NEWSLETTER_PRESETS = [
  { name: "Morning Brew", url: "https://www.morningbrew.com/issues/latest", markets: true },
  { name: "Tech Brew", url: "https://www.techbrew.com/issues/latest", markets: false },
] as const;
