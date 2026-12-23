// No "use client": pure, so it's unit tested.

/**
 * Whether a Supabase error says a table or function isn't there: a migration this code needs
 * hasn't been applied to that database yet (PostgREST PGRST202/PGRST205, Postgres 42P01/42883).
 */
export const isMissingDbObject = (error: { code?: string } | null | undefined) =>
  !!error && ["PGRST202", "PGRST205", "42P01", "42883"].includes(error.code ?? "");
