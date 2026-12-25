/**
 * The TALOS addresses the installed add-on answers: its manifest's externally_connectable and
 * settings.js's ALLOWED_BASES (tests/unit/extensionConnect.test.ts keeps the three equal). From
 * any other address Chrome hides the add-on from the page, so Connect can't reach it.
 */
export const CONNECTABLE_ORIGINS: readonly string[] = [
  "https://t4l0s.vercel.app",
  "https://talos-ap6p.vercel.app",
  "https://talos-staging.vercel.app",
  "http://localhost:3000",
];
