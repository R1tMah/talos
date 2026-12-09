// The bullet line-fit estimate (lib/bulletFit). "Known fit" here is derived, not observed:
// Jake's Resume (the fixture's preamble) sets bullets in cmr10 at \small = 10pt, on a line of
// 7.5in − 0.15in − 22pt = 509.18pt. Digits are 5pt wide in cmr10 with no kerns between them,
// and an interword space is 3.333pt, shrinking by up to 1.111pt; the template leaves one more
// space after the text. So a bullet of digit groups has a width you can add up by hand, and
// TeX's ragged-right rule (a line shrinks only while (10 + badness)² ≤ 200) says where it breaks.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { breakLines } from "@/lib/bulletFit/breakLines";
import { bulletLayout } from "@/lib/bulletFit/bulletLayout";
import { calibrate } from "@/lib/bulletFit/calibrate";
import { CM_METRICS } from "@/lib/bulletFit/cmMetrics";
import { lineFit } from "@/lib/bulletFit/lineFit";
import { paragraphItems } from "@/lib/bulletFit/paragraphItems";
import { readCalibration } from "@/lib/bulletFit/readCalibration";
import { texGlyphs } from "@/lib/bulletFit/texGlyphs";

const ROOT = new URL("../../", import.meta.url).pathname;
const SWE = readFileSync(`${ROOT}tests/fixtures/resumeTex/swe.tex`, "utf8");
const JAKE = SWE.slice(0, SWE.indexOf("\\begin{document}"));
const layout = bulletLayout(JAKE);

const latex = (body: string) => lineFit({ body, format: "latex" }, layout);
const plain = (body: string) => lineFit({ body, format: "plain" }, layout);
const digits = (n: number) => "0".repeat(n);
const words = (count: number, size: number) => Array(count).fill(digits(size)).join(" ");
describe("width table (AMS Computer Modern AFM)", () => {
  it("has the widths TeX uses: M is three i's, bold digits are wider", () => {
    expect(CM_METRICS.rm.widths.M).toBe(916);
    expect(CM_METRICS.rm.widths.i).toBe(277);
    expect(CM_METRICS.rm.widths["0"]).toBe(500);
    expect(CM_METRICS.bx.widths["0"]).toBe(575);
    expect(CM_METRICS.rm.kerns.AV).toBe(-111);
    expect(CM_METRICS.rm.space.width).toBeCloseTo(333.33, 1);
  });
});

describe("markup stripping", () => {
  it("keeps the text of bold, italics and links, in their fonts", () => {
    const g = texGlyphs("Built \\textbf{Go} and \\emph{it} \\href{https://x.io}{\\underline{site}}");
    expect(g.map((x) => x.ch).join("")).toBe("Built Go and it site");
    expect(g.filter((x) => x.font === "bx").map((x) => x.ch).join("")).toBe("Go");
    expect(g.filter((x) => x.font === "it").map((x) => x.ch).join("")).toBe("it");
  });

  it("turns escapes, math and TeX ligature input into what prints", () => {
    expect(texGlyphs("40\\% \\& C\\# \\$5 a\\_b \\{k\\} $\\sim$3 $\\rightarrow$ 2020--2021 ``q'' it's").map((x) => x.ch).join("")).toBe(
      "40% & C# $5 a_b {k} ∼3 → 2020–2021 “q” it’s",
    );
  });

  it("drops comments and lengths, collapses spaces, and scopes \\bfseries to its group", () => {
    expect(texGlyphs("a  \n  b % note\n c\\vspace{-2pt}").map((x) => x.ch).join("")).toBe("a b c");
    const g = texGlyphs("x {\\bfseries y} z");
    expect(g.map((x) => x.font).join(",")).toBe("rm,rm,bx,rm,rm");
  });

  it("measures a plain bullet as its escaped LaTeX", () => {
    expect(plain("Cut 40% of cost -> $2k saved").ratio).toBeCloseTo(latex("Cut 40\\% of cost $\\rightarrow$ \\$2k saved").ratio, 9);
  });
});

describe("paragraph material", () => {
  const width = (tex: string) => paragraphItems(texGlyphs(tex), 10).reduce((w, it) => w + it.width, 0);

  it("sets fi as one ligature glyph and kerns AV", () => {
    expect(width("fi")).toBeCloseTo(5.55, 9);
    expect(width("AV")).toBeCloseTo(7.5 + 7.5 - 1.11, 9);
  });

  it("is wider in bold", () => {
    expect(width("\\textbf{0000}")).toBeCloseTo(23, 9);
    expect(width("0000")).toBeCloseTo(20, 9);
  });

  it("widens a space after a sentence's period but not after an initial", () => {
    const space = (tex: string) => paragraphItems(texGlyphs(tex), 10).find((it) => it.kind === "glue")!.width;
    expect(space("a. b")).toBeCloseTo(4.444, 3);
    expect(space("U.S. b")).toBeCloseTo(3.333, 3);
    expect(space("a, b")).toBeCloseTo(3.333, 3);
  });
});

describe("layout from the preamble", () => {
  it("reads Jake's Resume: \\small in 11pt, 7.5in less two list indents, a trailing space", () => {
    expect(layout.fontSize).toBe(10);
    expect(layout.preambleWidth).toBeCloseTo(7.5 * 72.27 - 0.15 * 72.27 - 22, 6);
    expect(layout.trailingSpace).toBe(true);
    expect(layout.assumptions).toEqual([]);
  });

  it("reads geometry margins, paper and an explicit item indent", () => {
    const pre = `\\documentclass[a4paper,10pt]{article}
\\usepackage[margin=0.5in, left=2cm]{geometry}
\\newcommand{\\resumeItem}[1]{\\item\\footnotesize{#1}}
\\newcommand{\\resumeSubHeadingListStart}{\\begin{itemize}[leftmargin=0in, label={}]}
\\newcommand{\\resumeItemListStart}{\\begin{itemize}[leftmargin=10pt]}`;
    const l = bulletLayout(pre);
    expect(l.fontSize).toBe(8);
    expect(l.trailingSpace).toBe(false);
    expect(l.preambleWidth).toBeCloseTo(210 * 2.845274 - 2 * 28.45274 - 0.5 * 72.27 - 10, 4);
  });

  it("says what it assumed", () => {
    expect(bulletLayout("\\documentclass{article}").assumptions.length).toBeGreaterThan(0);
  });
});

describe("line fit on bullets of derived width", () => {
  // Nine groups of ten digits and one of d: 450 + 5d of digits, ten spaces of 3.333 (one of
  // them the template's trailing space) = 483.33 + 5d against 509.18.
  it("d = 5 fits with under a character to spare, so it's flagged nearly full", () => {
    const f = latex(`${words(9, 10)} ${digits(5)}`);
    expect(f.lines).toBe(1);
    expect(f.level).toBe("near");
    expect(f.charsLeft).toBe(0);
  });

  it("d = 7 is 9.15pt over, more than a third of the 11.1pt shrink, so it wraps and is flagged", () => {
    const f = latex(`${words(9, 10)} ${digits(7)}`);
    expect(f.lines).toBe(2);
    expect(f.level).toBe("over");
    expect(f.charsOver).toBe(2);
    expect(f.detail).toMatch(/about 2 characters over one line/);
  });

  it("d = 3 fits with room for three more", () => {
    const f = latex(`${words(9, 10)} ${digits(3)}`);
    expect(f.lines).toBe(1);
    expect(f.level).toBe("ok");
    expect(f.charsLeft).toBe(3);
  });

  // 28 groups of "000": 420 + 28 × 3.333 = 513.33, 4.15pt over; the 31.1pt of shrink takes it
  // at badness 0. 29 groups: 531.67, 22.5pt over, badness 34: cheaper as two lines.
  it("a line shrinks its spaces to keep a bullet slightly over on one line", () => {
    expect(latex(words(28, 3)).lines).toBe(1);
    expect(latex(words(29, 3)).lines).toBe(2);
  });

  // Two words of 250 and 255pt: 508.33pt with their space, 511.67 with the trailing one,
  // over by more than the 2.2pt of shrink. The text fits; the template's space doesn't.
  it("text that fits only without the template's trailing space gets an empty second line", () => {
    const f = latex(`${digits(50)} ${digits(51)}`);
    expect(f.lines).toBe(2);
    expect(f.level).toBe("over");
    expect(f.detail).toMatch(/empty line/);
    expect(lineFit({ body: `${digits(50)} ${digits(51)}`, format: "latex" }, { ...layout, trailingSpace: false }).lines).toBe(1);
  });

  it("bold is wider: the same digits in \\textbf wrap", () => {
    expect(latex(words(9, 10)).lines).toBe(1);
    expect(latex(`\\textbf{${words(9, 10)}}`).lines).toBe(2);
  });
});

describe("line fit on real bullets", () => {
  // Real bullets, far enough from the edge (over 15% of a line) that the estimate's error
  // (under 1pt for plain text; see .builder/progress.md) can't change the answer.
  it("the fixture's bullets fit on one line", () => {
    for (const b of [
      "Built a \\textbf{TypeScript} service that routed $\\sim$500 daily shipments, cutting manual dispatch by 40\\%",
      "Moved the nightly batch job from cron to a queue $\\rightarrow$ failed runs now retry within 5 minutes",
      "Ran 200+ simulation trials \\& summarized results for the weekly lab meeting",
    ]) {
      const f = latex(b);
      expect(f.lines, b).toBe(1);
      expect(f.level, b).toBe("ok");
      expect(f.ratio, b).toBeLessThan(0.85);
    }
  });

  it("a long bullet spills a few words onto a second line", () => {
    const f = plain(
      "Designed and shipped a real-time fraud detection pipeline in Go and Kafka that scored 2M events per day with p99 latency under 40ms",
    );
    expect(f.lines).toBe(2);
    expect(f.level).toBe("over");
    expect(f.ratio).toBeGreaterThan(1.05);
    expect(f.ratio).toBeLessThan(1.3);
  });

  it("a bullet written to be two lines, with a full second line, isn't flagged", () => {
    const f = plain(
      "Led the migration of a monolithic billing system to event-driven services, splitting it into eleven deployable units with their own databases and contracts, and wrote the runbooks the on-call team now uses during incidents",
    );
    expect(f.lines).toBe(2);
    expect(f.level).toBe("ok");
    expect(f.label).toBe("2 lines");
  });
});

describe("line breaking", () => {
  it("never breaks without breakable glue, and reports a word too wide as overfull", () => {
    const r = breakLines(paragraphItems(texGlyphs(digits(200)), 10), 509);
    expect(r.widths.length).toBe(1);
    expect(r.overfull).toBe(true);
  });
});

describe("calibration", () => {
  const near = `${words(9, 10)} ${digits(7)}`; // estimated 2 lines, 9.15pt over at 509.18

  it("'it fits on one line' widens the line just enough for that bullet, and other bullets follow", () => {
    const cal = calibrate(null, { body: near, format: "latex" }, layout, 1);
    expect(cal.min).toBeGreaterThan(layout.preambleWidth);
    expect(cal.max).toBeUndefined();
    const l = bulletLayout(JAKE, cal);
    expect(lineFit({ body: near, format: "latex" }, l).lines).toBe(1);
    const other = { body: `${words(9, 10)} ${digits(5)}`, format: "latex" };
    expect(lineFit(other, l).charsLeft).toBe(lineFit(other, layout).charsLeft + 2);
  });

  it("'it wraps' narrows the line below what that bullet needs", () => {
    const fits = `${words(9, 10)} ${digits(3)}`;
    const cal = calibrate(null, { body: fits, format: "latex" }, layout, 2);
    expect(cal.max).toBeLessThan(layout.preambleWidth);
    expect(lineFit({ body: fits, format: "latex" }, bulletLayout(JAKE, cal)).lines).toBe(2);
  });

  it("keeps older bounds that agree and drops ones the newest observation contradicts", () => {
    const wide = calibrate(null, { body: near, format: "latex" }, layout, 1);
    const both = calibrate(wide, { body: `${words(9, 10)} ${digits(12)}`, format: "latex" }, layout, 2);
    expect(both.min).toBe(wide.min);
    expect(both.max).toBeGreaterThan(wide.min!);
    const flipped = calibrate(both, { body: near, format: "latex" }, layout, 2);
    expect(flipped.min).not.toBe(wide.min);
    expect(lineFit({ body: near, format: "latex" }, bulletLayout(JAKE, flipped)).lines).toBe(2);
  });

  it("leaves out a bound a short bullet gives, which says nothing about the line", () => {
    const wide = calibrate(null, { body: near, format: "latex" }, layout, 1);
    expect(calibrate(wide, { body: "Led a team", format: "plain" }, layout, 1)).toEqual(wide);
  });

  it("reads a stored value defensively", () => {
    expect(readCalibration(null)).toBeNull();
    expect(readCalibration({ min: "5" })).toBeNull();
    expect(readCalibration([1])).toBeNull();
    expect(readCalibration({ min: 510.2, max: 0 })).toEqual({ min: 510.2 });
  });
});
