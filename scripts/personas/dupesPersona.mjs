import { addOpportunity } from "./addOpportunity.mjs";
import { setUpAccount } from "./setUpAccount.mjs";

/** The posting saved three ways below. Typed again, or pasted into Add opportunity, it's flagged. */
export const DUPE_LINK = "https://careers.summitoutdoor.example/jobs/4821";

/**
 * Avery, a retail operations manager in Denver, who saved the same posting by three paths: a CSV
 * import, the Chrome extension and the Add opportunity sheet. Each stored it its own way (a `www.`
 * and trailing slash, a `#fragment`, different spacing and case), so the duplicate rule has to
 * normalize to see one job. A fourth job shares the host and path but not the query, which is a
 * different posting and must not be flagged. Its Career setup leaves out Contacts and Documents.
 */
export const dupesPersona = {
  name: "dupes",
  timezone: "America/Denver",
  test: `Add opportunity with ${DUPE_LINK} (or "Summit Outdoor Co" / "Store Operations Manager"): flagged against the imported, extension and typed copies; the Bluebird query-string job is not`,
  async seed(w) {
    await setUpAccount(w, { timezone: "America/Denver", intents: ["job"], off: ["leetcode", "sysdesign", "aiassisted", "contacts", "resume"] });

    await w.save("import_applications", {
      p_duplicates: "skip",
      p_rows: [
        { company: "Summit Outdoor Co", position: "Store Operations Manager", applied_date: w.day(-21), status: "Applied", link: "https://www.careers.summitoutdoor.example/jobs/4821/" },
        { company: "Bluebird Bakery Group", position: "Regional Marketing Manager", applied_date: w.day(-19), status: "Applied", link: "https://careers.bluebird.example/jobs/77?src=linkedin" },
        { company: "Granary Market", position: "Assistant Store Manager", applied_date: w.day(-18), status: "Interview", link: "" },
        { company: "Pikes Peak Outfitters", position: "District Manager", applied_date: w.day(-16), status: "Rejected", link: "" },
      ],
    });
    // What the extension saves (exact link from the tab, with the fragment the page had) and the
    // name as that page spelled it.
    await w.save("extension_save_to_apply", {
      p_company: "Summit Outdoor Co.", p_position: "Store Ops Manager", p_url: `${DUPE_LINK}#apply`, p_jd: "Run daily operations for our flagship Denver store.",
    });
    // Typed on the sheet: the same name with other spacing and case, no link.
    await addOpportunity(w, { org: "summit outdoor  co", role: "store operations manager", saved: -3 });
    // Same host and path as the imported Bluebird job, another query: a different posting.
    await addOpportunity(w, { org: "Bluebird Bakery Group", role: "Brand Marketing Lead", link: "https://careers.bluebird.example/jobs/77?src=indeed&req=78", applied: -8 });
    await addOpportunity(w, { org: "Mile High Grocers", role: "Store Manager", applied: -5, link: "https://milehighgrocers.example/careers/store-manager" });
  },
};
