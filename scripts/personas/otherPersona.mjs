import { addInterviewRounds } from "./addInterviewRounds.mjs";
import { addOpportunity } from "./addOpportunity.mjs";
import { DUPE_LINK } from "./dupesPersona.mjs";
import { setUpAccount } from "./setUpAccount.mjs";

/**
 * Morgan, a second ordinary account in London, applying to the same organizations as the other
 * personas (and the very posting `dupes` saved), so a leak between accounts would show as an extra
 * row or a wrong duplicate flag. Contacts and Preparation are on but empty.
 */
export const otherPersona = {
  name: "other",
  timezone: "Europe/London",
  test: "Sees only its own jobs though the names overlap; dupes sees no flag from this account's copy; empty Contacts and Preparation; a New York interview shown in London time",
  async seed(w) {
    await setUpAccount(w, { timezone: "Europe/London", intents: ["job"], off: ["leetcode", "sysdesign", "aiassisted"] });

    const lakeshore = await addOpportunity(w, { org: "Lakeshore General Hospital", role: "Nurse Manager, Medical-Surgical", applied: -12, history: ["Applied", "Interview"] });
    await addOpportunity(w, { org: "Kestrel AI", role: "Software Engineer, Inference Platform", applied: -9, link: "https://jobs.kestrel-ai.example/positions/4471" });
    await addOpportunity(w, { org: "Summit Outdoor Co", role: "Store Operations Manager", saved: -4, link: DUPE_LINK });
    await addOpportunity(w, { org: "Harbor & Pine Agency", role: "Senior Marketing Manager", applied: -6, history: ["Applied", "Rejected"] });
    await addInterviewRounds(w, lakeshore, [{ kind: "Interview", when: 4, at: "09:00", zone: "America/New_York", minutes: 45, round: "Video interview" }]);
  },
};
