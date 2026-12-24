// The owner's resumes render byte for byte as they did before 9D-02 (certifications and custom
// sections). The expected files were written by the code before that change; regenerate them
// only on purpose (npx vitest run -u).

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { generate, merge, parse, resolveSelection, selectionFromParsed, toPlainText, type Selection } from "@/lib/resumeTex";

const fixture = (name: string) => readFileSync(new URL(`../fixtures/resumeTex/${name}`, import.meta.url), "utf8");
const golden = (name: string) => new URL(`../fixtures/resumeTex/golden/${name}`, import.meta.url).pathname;

describe("golden: existing kinds render unchanged", () => {
  for (const name of ["swe", "aiml"] as const) {
    it(`${name}.tex: generated LaTeX and plain text`, async () => {
      const parsed = parse(fixture(`${name}.tex`));
      const sel = selectionFromParsed(parsed);
      const tpl = { preambleTex: parsed.preambleTex, headerTex: parsed.headerTex, skillsOpenTex: parsed.skillsOpenTex, sectionOrder: parsed.sectionOrder };
      await expect(generate(tpl, sel)).toMatchFileSnapshot(golden(`${name}.generated.tex`));
      await expect(toPlainText(tpl, sel)).toMatchFileSnapshot(golden(`${name}.plain.txt`));
    });
  }

  it("merged bank, each template's base: LaTeX and plain text, with a title no section matches", async () => {
    const m = merge(parse(fixture("swe.tex")), parse(fixture("aiml.tex")));
    for (const t of m.templates) {
      // A title outside every alias rendered nothing before; with no custom entries it still does.
      const order = [...t.sectionOrder, "Leadership"];
      const sel: Selection = { ...resolveSelection(m, t.baseSelection), sectionOrder: order };
      const tpl = { preambleTex: t.preambleTex, headerTex: t.headerTex, skillsOpenTex: t.skillsOpenTex, sectionOrder: order };
      const slug = t.name.replace(/[^A-Za-z]/g, "").toLowerCase();
      await expect(generate(tpl, sel)).toMatchFileSnapshot(golden(`merged.${slug}.tex`));
      await expect(toPlainText(tpl, sel)).toMatchFileSnapshot(golden(`merged.${slug}.plain.txt`));
    }
  });
});
