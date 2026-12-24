import { fillPrompt } from "./resume";

/** The resume Copy as prompt fills {{resume}} with: a base, or one already saved for this job. */
export interface PromptMaterial {
  kind: "base" | "saved";
  /** "General base resume", "Resume saved for this job on Dec 3". */
  label: string;
  text: string;
}

/**
 * The prompt Copy as prompt copies, and the plain list of what goes into it: only what the
 * wording asks for (its {{...}} slots), in the order job description, resume, company, role.
 * Nothing else is ever added.
 */
export function buildPrompt(
  wording: string,
  job: { jobDescription: string; company: string; position: string },
  material: PromptMaterial | null,
): { text: string; included: string[] } {
  const uses = (slot: string) => wording.includes(`{{${slot}}}`);
  const resume = material?.text.trim() ? material.text : "";
  const included: string[] = [];
  if (uses("job_description")) included.push("The job description");
  if (uses("resume")) included.push(!material ? "No resume (left blank)" : resume ? material.label : `${material.label} (empty, left blank)`);
  if (uses("company")) included.push(`Company: ${job.company}`);
  if (uses("role")) included.push(`Role: ${job.position}`);
  return {
    text: fillPrompt(wording, { job_description: job.jobDescription, resume, company: job.company, role: job.position }),
    included,
  };
}
