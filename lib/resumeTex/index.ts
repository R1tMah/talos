// Resume Studio's LaTeX core: pure, deterministic, no database, React or network.
// Import from "@/lib/resumeTex".

export * from "./types";
export { escapePlain, plainToLatex, latexToPlain, nonAsciiWarnings, latexWarnings, unbalancedBraceIndex, latexArgumentProblem, endsInComment, endsWithBackslash, escapeUrl, urlProblem, ESCAPES, PASS_THROUGH } from "./escape";
export type { LatexToPlainResult, NonAsciiWarning, LatexWarning } from "./escape";
export { parse, sectionKind, SECTION_ALIASES } from "./parse";
export {
  generate,
  generateSections,
  selectionFromParsed,
  copyLatexBlockers,
  datesToTex,
  bulletToTex,
  resolveSection,
  DEFAULT_SECTION_TITLES,
  SKILLS_OPEN,
  SKILLS_CLOSE,
} from "./generate";
export type { CopyBlocker } from "./generate";
export { merge, mergeTagged, resolveSelection, entryKey, matchText } from "./merge";
export type { Tag, TaggedTemplate, BankBullet, BankEntry, BankSkillLine, BaseSelectionRef, BankTemplate, MergeResult } from "./merge";
export { toPlainText, texToText } from "./plain";
export { texHash } from "./hash";
export { normalizeForGolden, layoutForGolden, compareGolden, goldenCheck, goldenCheckMerged } from "./golden";
export type { GoldenResult } from "./golden";
