/**
 * What finishing onboarding leaves: the persona's timezone, onboarding done with the reasons they
 * picked, and the trackers they turned off archived (the Career setup's record is these switches).
 */
export async function setUpAccount(w, { timezone, intents, off = [] }) {
  await w.save("update_settings", { p_changes: { timezone } });
  await w.save("update_onboarding", { p_changes: { step: "done", intents } });
  for (const tab of off) await w.save("set_tab_archived", { p_tab: tab, p_archived: true }, ["saved", "unchanged"]);
}
