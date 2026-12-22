// @vitest-environment happy-dom
import { act, createElement, useState } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { SuggestedTargets } from "@/components/health/SuggestedTargets";

it("calculates an estimate and updates the suggested calorie goal without overwriting custom goals", async () => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);

  function Goals() {
    const [pace, setPace] = useState(1);
    const [calories, setCalories] = useState("2000");
    const [protein, setProtein] = useState("100");
    return createElement("div", null,
      createElement("button", { onClick: () => setPace((p) => p + 0.5) }, "Change pace"),
      createElement(SuggestedTargets, {
        direction: "lose", pace, calories, protein,
        onChange: (c, p) => { setCalories(c); setProtein(p); },
      }),
    );
  }

  const button = (label: string) => [...container.querySelectorAll("button")].find((b) => b.textContent === label)!;
  const input = (label: string) => [...container.querySelectorAll("label")].find((l) => l.textContent === label)!.querySelector("input")!;
  const enter = (label: string, value: string) => act(async () => {
    const field = input(label);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const click = (label: string) => act(async () => button(label).click());

  try {
    await act(async () => root.render(createElement(Goals)));
    await act(async () => { container.querySelector("details")!.open = true; });
    await enter("Height (ft)", "4");
    await enter("Height (in)", "10");
    await enter("Weight (lb)", "302");
    await enter("Age", "20");
    await click("Male");
    await act(async () => {
      const activity = container.querySelector("select")!;
      activity.value = "moderate";
      activity.dispatchEvent(new Event("change", { bubbles: true }));
    });

    expect(input("Calorie goal (kcal/day)").value).toBe("2000");
    await click("Calculate and fill goals");
    expect(container.textContent).toContain("Estimated maintenance · 3,403 kcal/day");
    expect(container.textContent).toContain("0.7 g per pound");
    expect(input("Calorie goal (kcal/day)").value).toBe("2903");
    expect(input("Protein goal (g/day)").value).toBe("211");

    await enter("Protein goal (g/day)", "180");
    await click("Change pace");
    expect(input("Calorie goal (kcal/day)").value).toBe("2653");
    expect(input("Protein goal (g/day)").value).toBe("180");
    await enter("Calorie goal (kcal/day)", "2700");
    await click("Change pace");
    expect(input("Calorie goal (kcal/day)").value).toBe("2700");

    await enter("Weight (lb)", "300");
    expect(container.textContent).not.toContain("Estimated maintenance ·");
    expect(input("Calorie goal (kcal/day)").value).toBe("2700");
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
