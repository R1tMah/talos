import { addInterviewRounds } from "./addInterviewRounds.mjs";
import { addOpportunity } from "./addOpportunity.mjs";
import { setUpAccount } from "./setUpAccount.mjs";

/**
 * Jordan, a marketing manager in New York who turned AI off. Enough records that every place AI
 * could appear (Chat, the job page's helpers, imports, the inbox, Copy as prompt) has something
 * to act on, so a hidden or refused entry point shows.
 */
export const noaiPersona = {
  name: "noai",
  timezone: "America/New_York",
  test: "AI off: no Chat, no AI buttons on jobs, contacts or documents, no inbox scan; AI routes refuse; manual entry, CSV and Undo still work",
  async seed(w) {
    await setUpAccount(w, { timezone: "America/New_York", intents: ["job", "journal"], off: ["leetcode", "sysdesign", "aiassisted"] });
    await w.save("set_my_ai", { p_on: false });
    await w.save("set_inbox_scan", { p_enabled: false });

    const harbor = await addOpportunity(w, {
      org: "Harbor & Pine Agency", role: "Senior Marketing Manager", link: "https://harborpine.example/careers/smm", applied: -20, history: ["Applied", "Interview"],
      description: "Own lifecycle marketing for three consumer brands. Seven years in marketing, two managing a team.",
    });
    await addOpportunity(w, { org: "Lumen Health", role: "Content Marketing Lead", applied: -14, history: ["Applied", "Assessment"], note: "Writing exercise due Friday." });
    await addOpportunity(w, { org: "Tessellate", role: "Product Marketing Manager", applied: -9 });
    await addOpportunity(w, { org: "Quillstone Publishing", role: "Marketing Director", saved: -2, link: "https://quillstone.example/jobs/marketing-director" });
    await addInterviewRounds(w, harbor, [
      { kind: "Recruiter screen", when: -15, round: "Phone screen" },
      { kind: "Interview", when: 2, at: "11:00", zone: "America/New_York", minutes: 60, round: "Hiring manager" },
    ]);
    const contact = (await w.save("add_contact", { p_name: "Leah Stein", p_organization: "Harbor & Pine Agency", p_role: "Recruiter", p_kind: "recruiter" })).row;
    await w.save("link_contact_opportunity", { p_contact_id: contact.id, p_record_id: harbor.id });
    await w.save("set_contact_follow_up", { p_contact_id: contact.id, p_body: "Send Leah the portfolio link", p_due: w.day(1), p_date: w.today });
    await w.save("create_document", { p_kind: "portfolio", p_name: "Campaign portfolio", p_url: "https://portfolio.example/jordan" });
    const type = (await w.save("add_prep_activity_type", { p_name: "Case study practice" })).row;
    await w.save("log_prep_entry", { p_date: w.day(-3), p_activity_type_id: type.id, p_duration_minutes: 40, p_record_id: harbor.id });
    await w.save("add_note", { p_kind: "personal", p_date: w.day(-1), p_body: "Good walk in the park. The interview nerves are less this time." });
  },
};
