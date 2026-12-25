/**
 * Other words a tracker is found by in the group sheet's search, by card id: what people call it
 * when that isn't in its title. They match at the start of a word, after title matches.
 */
export const TRACKER_SEARCH_ALIASES: Readonly<Record<string, readonly string[]>> = {
  weight: ["scale", "body", "bodyweight", "fitness", "health"],
  lifts: ["gym", "workout", "strength", "fitness", "health"],
  nutrition: ["nutrition", "calories", "kcal", "protein", "macros", "meals", "diet", "health"],
  meals: ["food", "nutrition", "recipes"],
  foods: ["nutrition", "ingredients"],
  runs: ["running", "cardio", "miles", "fitness", "health"],
  applications: ["jobs", "recruiting", "apply"],
  callbacks: ["interviews", "recruiting", "jobs"],
  prep: ["practice", "interview practice", "research", "recruiting", "jobs"],
  leetcode: ["lc", "coding", "algorithms", "dsa", "problems"],
  sysdesign: ["sd", "architecture", "interviews"],
  aiassisted: ["ai"],
  behavioral: ["interviews", "stories", "star"],
  contacts: ["people", "network", "recruiter", "referral", "follow-up"],
  resume: ["cv", "documents", "cover letter", "portfolio", "files", "bullets", "bullet bank", "templates", "prompt"],
  personal: ["journal", "diary"],
  journal: ["journal", "diary"],
  content: ["journal", "writing", "posts"],
  experiences: ["experiences", "ideas"],
  "experiences-done": ["recommendations", "memories"],
  chess: ["games", "rating"],
  learning: ["study", "courses"],
  reminders: ["remind"],
  letters: ["future", "time capsule"],
  "letters-opened": ["letters", "time capsule"],
  portfolio: ["portfolio", "projects"],
  "portfolio-timeline": ["portfolio"],
  "portfolio-experience": ["portfolio", "work"],
};
