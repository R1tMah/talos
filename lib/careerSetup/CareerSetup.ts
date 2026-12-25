/**
 * The Career setup's answers: a general job search, or software-engineering preparation, and the
 * modules picked (card or tracker keys from CAREER_MODULES; Applications is always among them).
 * Stored nowhere of its own: the tracker switches are the record (careerSetupFrom reads it back).
 */
export interface CareerSetup {
  track: "general" | "swe";
  modules: string[];
}
