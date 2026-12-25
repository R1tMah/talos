import { addInterviewRounds } from "./addInterviewRounds.mjs";
import { addLibraryFile } from "./addLibraryFile.mjs";
import { addOpportunity } from "./addOpportunity.mjs";
import { setUpAccount } from "./setUpAccount.mjs";

const LEETCODE = [
  ["Two Sum", "Easy", "Arrays", "optimal"], ["Merge Intervals", "Medium", "Intervals", "solved"], ["Group Anagrams", "Medium", "Hashing", "optimal"],
  ["Top K Frequent Elements", "Medium", "Heap", "suboptimal"], ["Number of Islands", "Medium", "Graphs", "optimal"], ["Course Schedule", "Medium", "Graphs", "solved"],
  ["Coin Change", "Medium", "Dynamic Programming", "failed"], ["LRU Cache", "Medium", "Design", "solved"], ["Word Search", "Medium", "Backtracking", "suboptimal"],
  ["Trapping Rain Water", "Hard", "Two Pointers", "failed"], ["Merge k Sorted Lists", "Hard", "Heap", "solved"], ["Daily Temperatures", "Medium", "Stack", "optimal"],
  ["Longest Increasing Subsequence", "Medium", "Dynamic Programming", "suboptimal"], ["Clone Graph", "Medium", "Graphs", "optimal"],
  ["Minimum Window Substring", "Hard", "Sliding Window", "failed"], ["Search in Rotated Sorted Array", "Medium", "Binary Search", "solved"],
  ["Rotting Oranges", "Medium", "Graphs", "optimal"], ["Validate Binary Search Tree", "Medium", "Trees", "optimal"],
];

/**
 * Sam, a software engineer job hunting from Los Angeles, as deep in TALOS as the owner: the
 * software-engineering Career setup, the owner's 'OA Stage' plus custom statuses (one left
 * unclassified), assessments and interviews over several rounds (one on London time), LeetCode,
 * mocks, two resume bases with bank entries, tailored resume versions linked to jobs, attachments,
 * and archived and removed rows of every kind.
 */
export const swePersona = {
  name: "swe",
  timezone: "America/Los_Angeles",
  test: "SWE Career setup; custom statuses and stages (one unclassified); OA, recruiter and onsite rounds with debriefs and updates; LeetCode, mocks, resume bases and tailored versions; archived and removed rows stay hidden",
  async seed(w) {
    await setUpAccount(w, { timezone: "America/Los_Angeles", intents: ["job", "shape"], off: ["weight", "nutrition", "runs"] });

    // The owner's statuses: 'OA Stage' where new accounts say Assessment, and their own.
    const statuses = Object.fromEntries((await w.rows("application_statuses")).filter((s) => !s.deleted_at).map((s) => [s.name, s.id]));
    await w.save("rename_application_status", { p_id: statuses.Assessment, p_name: "OA Stage" });
    for (const [name, stage, reason] of [["Phone screen", "interview"], ["Take-home", "assessment"], ["Team match", "interview"], ["Ghosted", "closed", "no_response"], ["On hold"]]) {
      const id = (await w.save("add_application_status", { p_name: name })).row.id;
      if (stage) await w.save("set_application_status_stage", { p_status_id: id, p_stage: stage, p_closure_reason: reason ?? null });
    }

    const kestrel = await addOpportunity(w, {
      org: "Kestrel AI", role: "Software Engineer, Inference Platform", link: "https://jobs.kestrel-ai.example/positions/4471",
      saved: -62, applied: -60, history: ["Applied", "OA Stage", "Phone screen", "Interview", "Team match"], location: "San Francisco, CA (hybrid)", employmentType: "Full-time",
      description: "Build the serving stack for our models: request routing, batching, autoscaling. Go or Rust; Kubernetes.",
    });
    const thornbury = await addOpportunity(w, {
      org: "Thornbury Systems", role: "Backend Engineer", link: "https://thornbury.example/careers/backend-engineer",
      applied: -41, history: ["Applied", "OA Stage", "Interview"], location: "London, UK (remote from US)", employmentType: "Full-time",
    });
    const cobalt = await addOpportunity(w, { org: "Cobalt Systems", role: "Software Engineer II", applied: -55, history: ["Applied", "OA Stage", "Interview", "Rejected"] });
    const pinecrest = await addOpportunity(w, { org: "Pinecrest Robotics", role: "Software Engineer, Perception", applied: -50, history: ["Applied", "Take-home", "Offer"] });
    const vantage = await addOpportunity(w, { org: "Vantage Cloud", role: "Platform Engineer", applied: -47, history: ["Applied", "OA Stage", "Rejected"] });
    await addOpportunity(w, { org: "Meridian Data", role: "Data Platform Engineer", applied: -44, history: ["Applied", "Ghosted"] });
    const sparrow = await addOpportunity(w, { org: "Sparrow Payments", role: "Backend Engineer, Ledger", applied: -36, history: ["Applied", "Phone screen", "On hold"] });
    await addOpportunity(w, { org: "Halcyon Bio", role: "Software Engineer, Lab Automation", applied: -30, history: ["Applied", "OA Stage"] });
    await addOpportunity(w, { org: "Ridgeline Software", role: "Full Stack Engineer", applied: -26, history: ["Applied", "Withdrawn"] });
    await addOpportunity(w, { org: "Granite Security", role: "Security Engineer, Detection", applied: -21 });
    await addOpportunity(w, { org: "Waypoint Maps", role: "Software Engineer, Routing", applied: -14, link: "https://waypoint.example/jobs/routing-swe?gh_jid=5521" });
    await addOpportunity(w, { org: "Lattice Works", role: "Infrastructure Engineer", saved: -12, applied: -10 });
    await addOpportunity(w, { org: "Copperline", role: "Software Engineer", applied: -6 });
    await addOpportunity(w, { org: "Orbital Commerce", role: "Backend Engineer, Checkout", saved: -4, link: "https://orbital.example/careers/9931" });
    await addOpportunity(w, { org: "Fernway", role: "Software Engineer, Growth", saved: -1 });
    const removedApp = await addOpportunity(w, { org: "Nimbus Media", role: "Software Engineer, Video", applied: -52 });
    const dismissed = await addOpportunity(w, { org: "Juniper Learning", role: "Software Engineer", saved: -20 });

    // Assessments, calls and interviews, round by round.
    for (const [job, when, score, outcome] of [[kestrel, -55, "4/4", "Passed"], [thornbury, -36, "3/3", "Passed"], [cobalt, -50, "2/2", "Passed"], [vantage, -42, "1/2", "Rejected"]]) {
      await w.save("log_callback", { p_date: w.day(when), p_company: job.org, p_kind: "OA", p_score: score, p_outcome: outcome });
    }
    const [kestrelPhone, , kestrelDesign] = await addInterviewRounds(w, kestrel, [
      { kind: "Recruiter screen", when: -48, at: "10:00", zone: "America/Los_Angeles", minutes: 30, round: "Recruiter call" },
      { kind: "Interview", when: -40, at: "11:00", zone: "America/Los_Angeles", minutes: 60, round: "Technical phone screen",
        debrief: "Rate limiter in Go. Got the sliding window version working; talked through Redis for the distributed one." },
      { kind: "Interview", when: -25, at: "09:00", zone: "America/Los_Angeles", minutes: 60, round: "Onsite 1: System design",
        debrief: "Design a batching layer for inference requests. Spent too long on the queue; should have sized GPUs first." },
      { kind: "Interview", when: -25, at: "10:30", zone: "America/Los_Angeles", minutes: 60, round: "Onsite 2: Coding", debrief: "Interval scheduling, then a follow-up with priorities. Clean." },
      { kind: "Interview", when: -25, at: "13:00", zone: "America/Los_Angeles", minutes: 45, round: "Onsite 3: Behavioral" },
      { kind: "Interview", when: 2, at: "15:00", zone: "America/Los_Angeles", minutes: 30, round: "Team match: Serving team", meeting: "Zoom" },
    ]);
    await w.save("add_callback_update", { p_callback_id: kestrelPhone, p_body: "Recruiter says the team wants someone in office two days a week." });
    const thread = (await w.save("add_callback_update", { p_callback_id: kestrelDesign, p_body: "Feedback: strong on tradeoffs, wanted more numbers." })).row;
    await w.save("add_callback_update", { p_callback_id: kestrelDesign, p_body: "Practice capacity estimates before the next one.", p_parent_id: thread.id });
    // On Thornbury's London time: the final at 2 PM there is 6 AM in Los Angeles.
    await addInterviewRounds(w, thornbury, [
      { kind: "Interview", when: -20, at: "17:00", zone: "Europe/London", minutes: 60, round: "Technical interview", debrief: "Pairing on a flaky retry loop. Fun." },
      { kind: "Interview", when: 5, at: "14:00", zone: "Europe/London", minutes: 90, round: "Final: architecture and values", meeting: "Google Meet; they'll send the link the day before" },
    ]);
    await addInterviewRounds(w, cobalt, [
      { kind: "Interview", when: -44, round: "Phone screen" },
      { kind: "Interview", when: -35, round: "Onsite", debrief: "Two coding rounds and a design round. The design round went sideways on consistency." },
    ]);
    await addInterviewRounds(w, pinecrest, [
      { kind: "Assessment", when: -45, round: "Take-home: point cloud clustering" },
      { kind: "Interview", when: -33, round: "Take-home review" },
      { kind: "Follow-up", when: -12, round: "Offer call", debrief: "Offer: base, equity, sign-on. Deadline in two weeks." },
    ]);
    const sparrowCall = (await addInterviewRounds(w, sparrow, [{ kind: "Recruiter screen", when: -31, round: "Recruiter call" }]))[0];
    await w.save("delete_callback", { p_id: sparrowCall });

    // LeetCode most evenings, the failures marked for redo; one entry removed.
    const lc = [];
    for (const [k, [title, difficulty, topic, result]] of LEETCODE.entries()) {
      lc.push((await w.save("log_leetcode", {
        p_date: w.day(-58 + k * 3), p_title: title, p_minutes: difficulty === "Hard" ? 50 : 25, p_hints: result === "failed" ? "Looked at the approach" : null,
        p_result: result, p_redo: result === "failed" || result === "suboptimal", p_notes: null, p_difficulty: difficulty, p_topic: topic,
      })).row.id);
    }
    await w.save("delete_leetcode", { p_id: lc[3] });

    // Mocks.
    await w.save("add_note", { p_kind: "sysdesign", p_date: w.day(-33), p_body: "Mock: design a URL shortener. Estimates were slow; the cache discussion was good." });
    await w.save("add_note", { p_kind: "sysdesign", p_date: w.day(-28), p_body: "Mock: inference batching (prep for Kestrel). Size the fleet first next time." });
    await w.save("add_note", { p_kind: "aiassisted", p_date: w.day(-18), p_body: "Built a CSV dedupe tool with an assistant in 40 minutes. Over-trusted the first suggestion for parsing." });

    // Two resume bases with bank entries tagged for each.
    const swe = (await w.save("add_resume_template", { p_source_id: null, p_name: "SWE" })).row;
    const backend = (await w.save("add_resume_template", { p_source_id: null, p_name: "Backend" })).row;
    const job = (await w.save("add_resume_entry", { p_kind: "experience", p_title: "Software Engineer", p_org: "Brightpath Analytics", p_tech: "Go, Postgres, Kafka", p_dates_text: "2023 – 2025", p_url: null, p_raw_tex: null, p_tags: [swe.tag_key, backend.tag_key] })).row;
    await w.save("save_bullet_to_bank", { p_entry_id: job.id, p_body: "Cut p99 ingest latency from 900 ms to 120 ms by batching Kafka writes", p_tags: [swe.tag_key, backend.tag_key] });
    await w.save("save_bullet_to_bank", { p_entry_id: job.id, p_body: "Led the move of 40 services to a shared deploy pipeline", p_tags: [swe.tag_key] });
    const project = (await w.save("add_resume_entry", { p_kind: "project", p_title: "Tilecache", p_org: null, p_tech: "Rust", p_dates_text: "2024", p_url: "https://github.com/example/tilecache", p_raw_tex: null, p_tags: [backend.tag_key] })).row;
    await w.save("save_bullet_to_bank", { p_entry_id: project.id, p_body: "A map tile cache serving 2k requests/s on one core", p_tags: [backend.tag_key] });

    // The library: a base resume and versions tailored for jobs, a portfolio link, an old resume archived, one removed.
    const resume = await addLibraryFile(w, { name: "Resume", fileName: "Sam Rivera - Resume.pdf", label: "Base" });
    const forKestrel = await addLibraryFile(w, { documentId: resume.documentId, name: "Resume", fileName: "Sam Rivera - Kestrel.pdf", label: "Tailored: Kestrel AI", makeCurrent: false });
    const forThornbury = await addLibraryFile(w, { documentId: resume.documentId, name: "Resume", fileName: "Sam Rivera - Thornbury.pdf", label: "Tailored: Thornbury", makeCurrent: false });
    await w.save("link_document_version", { p_record_id: kestrel.id, p_version_id: forKestrel.versionId, p_use: "submitted" });
    await w.save("link_document_version", { p_record_id: thornbury.id, p_version_id: forThornbury.versionId, p_use: "submitted" });
    for (const j of [cobalt, pinecrest, vantage]) await w.save("link_document_version", { p_record_id: j.id, p_version_id: resume.versionId, p_use: "submitted" });
    await w.save("create_document", { p_kind: "portfolio", p_name: "GitHub", p_url: "https://github.com/example" });
    const old = await addLibraryFile(w, { name: "Resume 2023", fileName: "resume-2023.pdf" });
    await w.save("archive_document", { p_document_id: old.documentId });
    const scrap = await addLibraryFile(w, { kind: "cover_letter", name: "Cover letter draft", fileName: "cover.pdf" });
    await w.save("remove_document", { p_document_id: scrap.documentId });

    // Attachments on the jobs themselves.
    const path = await w.upload("job-attachments", kestrel.applicationId, "Kestrel offer prep notes");
    await w.save("attach_job_file", { p_application_id: kestrel.applicationId, p_reminder_id: null, p_path: path, p_name: "Kestrel system design notes.pdf" });
    await w.save("add_job_attachment", { p_application_id: thornbury.applicationId, p_reminder_id: null, p_kind: "link", p_text: "https://thornbury.example/engineering-blog/retries", p_label: "Their post on retries" });
    await w.save("add_job_attachment", { p_application_id: pinecrest.applicationId, p_reminder_id: null, p_kind: "note", p_text: "Offer deadline: two weeks from the call. Ask about the equity refresh." });

    // People: a recruiter, a referral, and two who are archived or removed.
    const maya = (await w.save("add_contact", { p_name: "Maya Lin", p_organization: "Kestrel AI", p_role: "Technical Recruiter", p_kind: "recruiter", p_email: "maya@kestrel-ai.example" })).row;
    await w.save("link_contact_opportunity", { p_contact_id: maya.id, p_record_id: kestrel.id, p_relationship: "Recruiter" });
    await w.save("add_contact_interaction", { p_contact_id: maya.id, p_occurred_on: w.day(-48), p_kind: "call", p_record_id: kestrel.id });
    await w.save("add_contact_interaction", { p_contact_id: maya.id, p_occurred_on: w.day(-22), p_kind: "message_received", p_summary: "Onsite went well; moving to team match." });
    await w.save("set_contact_follow_up", { p_contact_id: maya.id, p_body: "Ask Maya which teams are in the match", p_due: w.day(1), p_date: w.today });
    const omar = (await w.save("add_contact", { p_name: "Omar Haddad", p_organization: "Thornbury Systems", p_role: "Staff Engineer", p_kind: "alumni", p_link: "https://www.linkedin.com/in/example-omar" })).row;
    await w.save("link_contact_opportunity", { p_contact_id: omar.id, p_record_id: thornbury.id, p_relationship: "Alumni, referred me" });
    await w.save("add_contact_interaction", { p_contact_id: omar.id, p_occurred_on: w.day(-43), p_kind: "coffee_chat", p_summary: "Video coffee. He submitted the referral that afternoon." });
    const old1 = (await w.save("add_contact", { p_name: "Chris Park", p_organization: "Vantage Cloud", p_kind: "recruiter" })).row;
    await w.save("archive_contact", { p_contact_id: old1.id });
    const old2 = (await w.save("add_contact", { p_name: "Wrong Person", p_organization: "Nimbus Media" })).row;
    await w.save("remove_contact", { p_contact_id: old2.id });

    // Preparation alongside LeetCode, one type archived.
    const design = (await w.save("add_prep_activity_type", { p_name: "System design reading" })).row;
    const behavioral = (await w.save("add_prep_activity_type", { p_name: "Behavioral stories" })).row;
    const flash = (await w.save("add_prep_activity_type", { p_name: "Flashcards" })).row;
    await w.save("log_prep_entry", { p_date: w.day(-27), p_activity_type_id: design.id, p_duration_minutes: 60, p_resources: "Designing Data-Intensive Applications, ch. 5", p_record_id: kestrel.id });
    await w.save("log_prep_entry", { p_date: w.day(-26), p_activity_type_id: behavioral.id, p_duration_minutes: 30, p_quantity: 6, p_unit: "stories" });
    await w.save("log_prep_entry", { p_date: w.day(-50), p_activity_type_id: flash.id, p_duration_minutes: 15 });
    await w.save("archive_prep_activity_type", { p_id: flash.id });
    await w.save("log_prep_entry", { p_date: w.day(-1), p_activity_type_id: design.id, p_duration_minutes: 45, p_notes: "Multi-region writes, for Thornbury's architecture round.", p_record_id: thornbury.id });

    await w.save("add_reminder", { p_body: "Decide on Pinecrest's offer", p_due: w.day(4), p_date: w.today });

    // Removed: an application deleted and a to-apply entry dismissed.
    await w.save("delete_application", { p_id: removedApp.applicationId });
    await w.save("dismiss_application_reminder", { p_id: dismissed.toApplyId });
  },
};
