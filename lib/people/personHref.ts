import type { Person } from "./Person";

export const personHref = (p: Pick<Person, "key">) => `/settings/people/${encodeURIComponent(p.key)}`;
