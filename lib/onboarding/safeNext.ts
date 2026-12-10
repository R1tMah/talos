/** A ?next= path to go to after signing in: same-site paths only, so it can't point elsewhere. */
export const safeNext = (next: string | null) => (next?.startsWith("/") && !next.startsWith("//") ? next : "/");
