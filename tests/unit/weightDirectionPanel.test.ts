// The weight direction screen starts with nothing picked, gives "Just observe" the same button as
// the others, asks a pace only for lose and gain, and drops a pace the new direction doesn't offer.
import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { WeightDirectionPanel } from "@/components/health/WeightDirectionPanel";
import type { WeightDirection } from "@/lib/health/WeightDirection";

const html = (value: WeightDirection | null, pace: number | null = null) =>
  renderToStaticMarkup(createElement(WeightDirectionPanel, { value, pace, onChange: () => {} }));

/** The panel's buttons by label, with their handlers, from its element tree (it has no hooks). */
function buttons(value: WeightDirection | null, pace: number | null, onChange: (d: WeightDirection, p: number | null) => void) {
  const found = new Map<string, () => void>();
  const walk = (n: ReactNode) => {
    if (Array.isArray(n)) return n.forEach(walk);
    if (!isValidElement(n)) return;
    const props = (n as ReactElement<{ children?: ReactNode; onClick?: () => void }>).props;
    if (n.type === "button") found.set([props.children].flat().join(""), props.onClick!);
    walk(props.children);
  };
  walk(WeightDirectionPanel({ value, pace, onChange }));
  return found;
}

describe("WeightDirectionPanel", () => {
  it("labels itself on Settings' sheet, and leaves it to health setup's own heading there", () => {
    expect(html(null)).toContain(">Your weight<");
    const hosted = renderToStaticMarkup(createElement(WeightDirectionPanel, { labelledBy: "ob-health-title", value: null, pace: null, onChange: () => {} }));
    expect(hosted).not.toContain("Your weight");
    expect(hosted).toContain('aria-labelledby="ob-health-title"');
  });

  it("starts with nothing picked and every answer alike", () => {
    const out = html(null);
    expect(out).not.toContain('aria-pressed="true"');
    const tags = [...out.matchAll(/<button[^>]*>(Lose|Maintain|Gain|Just observe)<\/button>/g)];
    expect(tags.map((m) => m[1])).toEqual(["Lose", "Maintain", "Gain", "Just observe"]);
    expect(new Set(tags.map((m) => m[0].replace(/>.*$/, ""))).size).toBe(1);
  });

  it("asks MyFitnessPal's paces for lose and gain, and nothing for maintain or observe", () => {
    expect(html("lose")).toMatch(/0\.5 lb.*1 lb.*1\.5 lb.*2 lb/);
    expect(html("gain")).toMatch(/0\.5 lb.*1 lb/);
    expect(html("gain")).not.toContain("1.5 lb");
    expect(html("maintain")).not.toContain(" lb<");
    expect(html("observe")).not.toContain(" lb<");
  });

  it("keeps a pace the new direction offers and drops one it doesn't", () => {
    const onChange = vi.fn();
    buttons("lose", 1, onChange).get("Gain")!();
    expect(onChange).toHaveBeenLastCalledWith("gain", 1);
    buttons("lose", 1.5, onChange).get("Gain")!();
    expect(onChange).toHaveBeenLastCalledWith("gain", null);
    buttons("lose", 1, onChange).get("Just observe")!();
    expect(onChange).toHaveBeenLastCalledWith("observe", null);
    buttons("gain", null, onChange).get("0.5 lb")!();
    expect(onChange).toHaveBeenLastCalledWith("gain", 0.5);
  });
});
