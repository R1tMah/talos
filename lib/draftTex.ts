import { generate, type Selection } from "./resumeTex/index";

/** The .tex for a draft: what Copy LaTeX copies and saves, and what Download .tex saves. One function, so the two can't differ. */
export function draftTex(t: { preambleTex: string; headerTex: string; skillsOpenTex: string; sectionOrder: string[] }, selection: Selection): string {
  return generate({ preambleTex: t.preambleTex, headerTex: t.headerTex, skillsOpenTex: t.skillsOpenTex, sectionOrder: t.sectionOrder }, selection);
}
