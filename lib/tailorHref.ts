import { jobHref } from "./jobHref";
import type { JobTarget } from "./resumeData";

/** A job's Tailor resume screen. */
export const tailorHref = (o: Pick<JobTarget, "kind" | "id">) => `${jobHref(o)}/resume`;
