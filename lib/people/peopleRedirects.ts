/**
 * The three owner pages People replaced, kept as redirects so old links and bookmarks land on
 * People. Temporary (307), so a browser doesn't remember them if a page comes back. Imported by
 * next.config.ts, so no `@/` imports here.
 */
export const peopleRedirects = [
  { source: "/settings/users", destination: "/settings/people", permanent: false },
  { source: "/settings/invites", destination: "/settings/people", permanent: false },
  { source: "/settings/beta-candidates", destination: "/settings/people", permanent: false },
  { source: "/settings/beta-candidates/:id", destination: "/settings/people/:id", permanent: false },
];
