// Inlined at build time, like lib/flags.ts: set NEXT_PUBLIC_ENV=staging on Vercel for the
// staging branch only. The staging app uses prod's database, so this is the one visible
// difference that keeps its tab from being mistaken for prod.
export const IS_STAGING = process.env.NEXT_PUBLIC_ENV?.trim().toLowerCase() === "staging";
