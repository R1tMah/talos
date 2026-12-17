import type { useDashboardDraft } from "./useDashboardDraft";

/** An edit session as the dashboard's components get it. */
export type DashboardDraftState = ReturnType<typeof useDashboardDraft>;
