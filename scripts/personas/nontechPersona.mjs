import { addInterviewRounds } from "./addInterviewRounds.mjs";
import { addLibraryFile } from "./addLibraryFile.mjs";
import { addOpportunity } from "./addOpportunity.mjs";
import { setUpAccount } from "./setUpAccount.mjs";

/**
 * Dana, an experienced registered nurse moving into nurse management or education, in Chicago.
 * A general Career setup (no software-engineering trackers), the new-account statuses, resumes
 * only as uploaded files, and interviews over several rounds, one of them on New York time.
 */
export const nontechPersona = {
  name: "nontech",
  timezone: "America/Chicago",
  test: "General Career setup with no LeetCode or mocks; 15 jobs over every stage; uploaded resumes linked to jobs; contacts with follow-ups; multi-round interviews, one on New York time",
  async seed(w) {
    await setUpAccount(w, {
      timezone: "America/Chicago",
      intents: ["job"],
      off: ["leetcode", "sysdesign", "aiassisted", "weight", "nutrition", "lifts", "runs", "experiences"],
    });

    const lakeshore = await addOpportunity(w, {
      org: "Lakeshore General Hospital", role: "Nurse Manager, Medical-Surgical", link: "https://careers.lakeshoregeneral.example/jobs/MS-2207",
      saved: -48, applied: -45, history: ["Applied", "Interview"], location: "Chicago, IL", employmentType: "Full-time",
      description: "Lead a 32-bed medical-surgical unit. Five years of acute care nursing and two in a charge or leadership role.",
    });
    const northside = await addOpportunity(w, {
      org: "Northside Children's Hospital", role: "Clinical Nurse Educator", link: "https://jobs.northsidechildrens.example/posting/8812",
      applied: -40, history: ["Applied", "Assessment", "Interview"], location: "Evanston, IL", employmentType: "Full-time",
      note: "Teaching demo: 15 minutes on central line care, slides optional.",
    });
    const prairie = await addOpportunity(w, {
      org: "Prairie Health Partners", role: "Patient Care Coordinator", applied: -38, history: ["Applied", "Interview", "Offer"], employmentType: "Full-time",
    });
    const mercy = await addOpportunity(w, { org: "Mercy Ridge Medical Center", role: "Charge Nurse, ICU", applied: -36, history: ["Applied", "Interview", "Rejected"] });
    await addOpportunity(w, { org: "Elmwood Senior Living", role: "Director of Nursing", applied: -33, history: ["Applied", "Withdrawn"] });
    await addOpportunity(w, { org: "Brightwater Home Health", role: "RN Case Manager", applied: -30, history: ["Applied", "No response"], employmentType: "Part-time" });
    const cedar = await addOpportunity(w, {
      org: "Cedar Valley Community College", role: "Clinical Instructor, Nursing", applied: -24, history: ["Applied", "Assessment"], employmentType: "Contract",
    });
    await addOpportunity(w, { org: "Harbor Point Urgent Care", role: "Lead Registered Nurse", applied: -20 });
    await addOpportunity(w, { org: "Westgate Surgical Center", role: "Perioperative Nurse Manager", applied: -15, link: "https://westgatesurgical.example/careers/periop-manager" });
    await addOpportunity(w, { org: "Oakline Health System", role: "Nurse Manager, Emergency Department", applied: -11, location: "Oak Park, IL" });
    await addOpportunity(w, { org: "Union Park Family Medicine", role: "Clinical Operations Manager", saved: -9, applied: -6 });
    await addOpportunity(w, { org: "Midway Rehabilitation Institute", role: "Nurse Educator, Rehabilitation", applied: -3 });
    await addOpportunity(w, { org: "Clearbrook Telehealth", role: "Registered Nurse, Virtual Care", saved: -5, link: "https://clearbrook.example/jobs/rn-virtual", employmentType: "Remote" });
    await addOpportunity(w, { org: "St. Aldric Hospital", role: "Nurse Manager, Oncology", saved: -2, note: "Ask Priya whether the unit is unionized." });
    await addOpportunity(w, { org: "Riverbend Clinic", role: "Practice Manager", saved: 0 });

    // Interviews: Lakeshore's third round is ahead, on New York time (the hiring director's).
    await addInterviewRounds(w, lakeshore, [
      { kind: "Recruiter screen", when: -38, at: "11:00", zone: "America/Chicago", minutes: 30, round: "Phone screen" },
      { kind: "Interview", when: -27, at: "14:00", zone: "America/Chicago", minutes: 60, round: "Panel with unit leadership",
        debrief: "Panel of four. Asked about staffing during a flu surge and handling a conflict between two charge nurses. Went well." },
      { kind: "Interview", when: 3, at: "10:00", zone: "America/New_York", minutes: 45, round: "Final with the CNO",
        meeting: "Video call, link in the confirmation email", prep: "Bring the retention numbers from 4 West and the precepting program outline." },
    ]);
    await addInterviewRounds(w, northside, [
      { kind: "Assessment", when: -30, round: "Teaching demonstration", debrief: "Demo ran 14 minutes. They liked the return-demonstration at the end." },
      { kind: "Interview", when: 1, at: "13:30", zone: "America/Chicago", minutes: 60, round: "Education team" },
    ]);
    await addInterviewRounds(w, prairie, [
      { kind: "Recruiter screen", when: -32, round: "Phone screen" },
      { kind: "Interview", when: -22, round: "Onsite" },
      { kind: "Follow-up", when: -10, round: "Offer call", debrief: "Verbal offer. Written offer to follow; asked for a start date in February." },
    ]);
    await addInterviewRounds(w, mercy, [{ kind: "Interview", when: -25, round: "Unit interview" }]);
    await addInterviewRounds(w, cedar, [{ kind: "Assessment", when: -4, round: "Sample lecture", status: "canceled", note: "They moved it; waiting on a new date." }]);

    // Resumes and letters, uploaded files only.
    const resume = await addLibraryFile(w, { name: "Resume, nurse leadership", fileName: "Dana Okafor resume.pdf", label: "October" });
    const resumeDec = await addLibraryFile(w, { documentId: resume.documentId, name: "Resume, nurse leadership", fileName: "Dana Okafor resume (Dec).pdf", label: "December, with the precepting program" });
    const letter = await addLibraryFile(w, { kind: "cover_letter", name: "Cover letter, education roles", fileName: "Cover letter - educator.pdf" });
    await addLibraryFile(w, { kind: "other", name: "Nursing license and BLS card", fileName: "License and BLS.pdf" });
    for (const job of [lakeshore, prairie, mercy]) await w.save("link_document_version", { p_record_id: job.id, p_version_id: resume.versionId, p_use: "submitted" });
    for (const job of [northside, cedar]) {
      await w.save("link_document_version", { p_record_id: job.id, p_version_id: resumeDec.versionId, p_use: "submitted" });
      await w.save("link_document_version", { p_record_id: job.id, p_version_id: letter.versionId, p_use: "submitted" });
    }

    // People, and the follow-ups they're owed.
    const recruiter = (await w.save("add_contact", { p_name: "Teresa Gomez", p_organization: "Lakeshore General Hospital", p_role: "Talent Acquisition Partner", p_kind: "recruiter", p_email: "teresa.gomez@lakeshoregeneral.example" })).row;
    await w.save("link_contact_opportunity", { p_contact_id: recruiter.id, p_record_id: lakeshore.id, p_relationship: "Recruiter" });
    await w.save("add_contact_interaction", { p_contact_id: recruiter.id, p_occurred_on: w.day(-38), p_kind: "call", p_summary: "Screen. Salary band confirmed; they want someone by March.", p_record_id: lakeshore.id });
    await w.save("set_contact_follow_up", { p_contact_id: recruiter.id, p_body: "Send references to Teresa", p_due: w.day(2), p_date: w.today });

    const priya = (await w.save("add_contact", { p_name: "Priya Raman", p_organization: "Prairie Health Partners", p_role: "Former charge nurse, now Director of Care", p_kind: "referral", p_phone: "(312) 555-0144" })).row;
    await w.save("link_contact_opportunity", { p_contact_id: priya.id, p_record_id: prairie.id, p_relationship: "Referred me" });
    await w.save("add_contact_interaction", { p_contact_id: priya.id, p_occurred_on: w.day(-41), p_kind: "coffee_chat", p_summary: "Coffee near the hospital. She'll pass my resume to the hiring manager." });
    await w.save("set_contact_follow_up", { p_contact_id: priya.id, p_body: "Thank Priya and tell her about the offer", p_due: w.day(-2), p_date: w.day(-9) });

    const manager = (await w.save("add_contact", { p_name: "Dr. Alan Brooks", p_organization: "Northside Children's Hospital", p_role: "Director of Clinical Education", p_kind: "hiring_manager" })).row;
    await w.save("link_contact_opportunity", { p_contact_id: manager.id, p_record_id: northside.id });
    await w.save("add_contact_interaction", { p_contact_id: manager.id, p_occurred_on: w.day(-30), p_kind: "meeting", p_summary: "Met after the teaching demo.", p_record_id: northside.id });

    // Preparation, in their own words.
    const stories = (await w.save("add_prep_activity_type", { p_name: "Leadership stories" })).row;
    const research = (await w.save("add_prep_activity_type", { p_name: "Hospital research" })).row;
    await w.save("log_prep_entry", { p_date: w.day(-29), p_activity_type_id: stories.id, p_duration_minutes: 45, p_notes: "Staffing surge, conflict resolution, a medication error and what changed after it." });
    await w.save("log_prep_entry", { p_date: w.day(-2), p_activity_type_id: research.id, p_duration_minutes: 30, p_notes: "Lakeshore's Magnet redesignation and the new tower.", p_record_id: lakeshore.id });
    await w.save("log_prep_entry", { p_date: w.day(-1), p_activity_type_id: stories.id, p_duration_minutes: 20, p_quantity: 3, p_unit: "stories", p_record_id: lakeshore.id });

    await w.save("add_reminder", { p_body: "Mail the signed offer questions to Prairie Health", p_due: w.day(1), p_date: w.today });
  },
};
