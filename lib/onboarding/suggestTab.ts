// A goal's suggested tab, from its words. First rule that matches wins, so the more specific
// rules ("system design", "work journal", "leetcode") sit above the general ones ("interview",
// "journal").
const RULES: { key: string; words: RegExp }[] = [
  // "10lb" has no word boundary before the unit, so a digit counts as one.
  { key: "weight", words: /(\b|\d)(lbs?|kgs?)\b|\b(weight|weigh|bodyweight|kilos?|pounds?|cutting|bulk|bulking)\b/ },
  { key: "lifts", words: /\b(lift|lifts|lifting|bench|squat|squats|deadlift|deadlifts|ohp|strength|powerlifting)\b/ },
  { key: "nutrition", words: /\b(food|eat|eating|calories?|cals?|protein|macros?|diet|meals?|nutrition|carbs?)\b/ },
  { key: "sysdesign", words: /\bsystem design\b/ },
  { key: "behavioral", words: /\bbehaviou?ral\b/ },
  { key: "leetcode", words: /\b(leetcode|leet code|lc|dsa|algorithms?|neetcode)\b/ },
  { key: "applications", words: /\b(apply|applying|applications?|apps|jobs?|recruiting|internships?|new grad|offers?|hired)\b/ },
  { key: "callbacks", words: /\b(interviews?|callbacks?|oa|oas)\b/ },
  { key: "runs", words: /\b(run|runs|running|jog|jogging|5k|10k|half marathon|marathon|miles?)\b/ },
  { key: "journal", words: /\bwork (journal|log)\b/ },
  { key: "personal", words: /\b(journal|journaling|diary|gratitude|reflect|reflection)\b/ },
  { key: "content", words: /\b(content|post|posting|youtube|tiktok|blog|newsletter|twitter|linkedin posts?)\b/ },
  { key: "learning", words: /\b(learn|learning|study|studying|course|courses|curriculum)\b/ },
  { key: "spending", words: /\b(spend|spending|budget|budgeting|save money|saving money|money|expenses?)\b/ },
  { key: "experiences", words: /\b(restaurants?|travel|try new|experiences?)\b/ },
];

/**
 * The tab key a goal suggests, or null. `available` is the set of tab keys that exist in this
 * build: Lifts, for one, only exists with the workout flag on.
 */
export function suggestTab(goal: string, available: ReadonlySet<string>): string | null {
  const text = goal.toLowerCase();
  return RULES.find((r) => available.has(r.key) && r.words.test(text))?.key ?? null;
}
