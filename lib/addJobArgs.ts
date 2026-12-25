import type { NewJob } from "./jobsApi";

/** add_job's arguments for the + sheet's new role. */
export const addJobArgs = (j: NewJob) => ({
  p_company: j.company, p_position: j.position, p_url: j.link, p_jd: j.jobDescription, p_date: j.date,
  p_applied: j.applied, p_status: j.status,
});
