/** Contract §2. The database enforces the same, except `name`, which only code does. */
export const CAPTURE_LIMITS = { name: 300, url: 2048, description: 200_000, location: 200, employmentType: 100 } as const;
