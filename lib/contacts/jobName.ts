// No "use client": pure, so it's unit tested.

/** "Role, Organization", either alone, or "Untitled job". */
export const jobName = (j: { organization: string; role: string }) => [j.role, j.organization].filter((x) => x.trim()).join(", ") || "Untitled job";
