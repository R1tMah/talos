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
  SKILLS_OPEN,
  SKILLS_CLOSE,
  skillsOpen,
} from "./generate";
export type { CopyBlocker } from "./generate";
export { merge, mergeTagged, resolveSelection, entryKey, matchText } from "./merge";
export type { Tag, TaggedTemplate, BankBullet, BankEntry, BankSkillLine, BaseSelectionRef, BankTemplate, MergeResult } from "./merge";
export { toPlainText, texToText } from "./plain";
export { customKind } from "./customKind";
export { customTitle } from "./customTitle";
export { entrySection } from "./entrySection";
export { isEntryKind } from "./isEntryKind";
export { sectionName } from "./sectionName";
export { sectionTitleKey } from "./sectionTitleKey";
export { texHash } from "./hash";
export { normalizeForGolden, layoutForGolden, compareGolden, goldenCheck, goldenCheckMerged } from "./golden";
export type { GoldenResult } from "./golden";
