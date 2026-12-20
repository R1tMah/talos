// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { OnboardingTextSize } from "@/components/onboarding/OnboardingTextSize";
import { clearUserStorage } from "@/lib/account/clearUserStorage";
import { settingsTextSize } from "@/lib/settingsTextSize";
import { settingsTheme } from "@/lib/settingsTheme";

const group = (host: Element, legend: string) =>
  [...host.querySelectorAll("fieldset")].find((f) => f.querySelector("legend")?.textContent === legend)!;
const sizes = (host: Element) => group(host, "Text size").querySelectorAll<HTMLInputElement>("input");
const themes = (host: Element) => group(host, "Theme").querySelectorAll<HTMLInputElement>("input");

afterEach(() => {
  settingsTextSize.setDom("normal");
  delete document.documentElement.dataset.theme;
  localStorage.clear();
  document.body.replaceChildren();
});

it("applies and restores the same device preference across onboarding and account transitions", async () => {
  const host = document.body.appendChild(document.createElement("div"));
  const first = createRoot(host);
  await act(async () => first.render(createElement(OnboardingTextSize)));
  expect(host.querySelector("summary")?.getAttribute("aria-label")).toBe("Appearance and text size");
  const details = host.querySelector("details")!;
  const [normal, large, extraLarge] = sizes(host);
  expect(normal.checked).toBe(true);
  expect(details.open).toBe(false);

  await act(async () => {
    details.open = true;
    large.click();
  });
  expect(large.checked).toBe(true);
  expect(document.documentElement.dataset.textSize).toBe("lg");

  act(() => details.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  expect(details.open).toBe(false);
  expect(settingsTextSize.read()).toBe("lg");

  await act(async () => {
    details.open = true;
    extraLarge.click();
  });
  act(() => first.unmount());
  clearUserStorage();
  const second = createRoot(host);
  await act(async () => second.render(createElement(OnboardingTextSize)));
  expect(settingsTextSize.read()).toBe("xl");
  expect(sizes(host)[2].checked).toBe(true);
  await act(async () => sizes(host)[0].click());
  expect(settingsTextSize.read()).toBe("normal");
  expect(document.documentElement.dataset.textSize).toBeUndefined();
  act(() => second.unmount());
});

it("offers System, Light, Dark first, shows what Settings shows, and saves a pick the way Settings does", async () => {
  const host = document.body.appendChild(document.createElement("div"));
  const first = createRoot(host);
  await act(async () => first.render(createElement(OnboardingTextSize)));
  const labels = [...themes(host)].map((i) => i.parentElement!.textContent);
  expect(labels).toEqual(["System", "Light", "Dark"]);
  expect(host.querySelector("fieldset legend")?.textContent).toBe("Theme");
  // A device that never chose is dark (themeScript), so Dark is what's checked.
  expect([...themes(host)].map((i) => i.checked)).toEqual([false, false, true]);

  await act(async () => themes(host)[1].click());
  expect(document.documentElement.dataset.theme).toBe("light");
  expect(localStorage.getItem("talos.theme")).toBe("light");
  expect(themes(host)[1].checked).toBe(true);

  await act(async () => themes(host)[0].click());
  expect(document.documentElement.dataset.theme).toBeUndefined();
  expect(settingsTheme.read()).toBe("system");
  act(() => first.unmount());

  // Device-level, like text size: it survives an account change and comes back checked.
  clearUserStorage();
  const second = createRoot(host);
  await act(async () => second.render(createElement(OnboardingTextSize)));
  expect(themes(host)[0].checked).toBe(true);
  act(() => second.unmount());
});

it("stays open when a press on an option blurs to nothing, and closes when focus moves elsewhere", async () => {
  const host = document.body.appendChild(document.createElement("div"));
  const outside = document.body.appendChild(document.createElement("button"));
  const root = createRoot(host);
  await act(async () => root.render(createElement(OnboardingTextSize)));
  const details = host.querySelector("details")!;
  const summary = host.querySelector("summary")!;
  details.open = true;
  // What a tap on an option does first: the summary loses focus to no element.
  await act(async () => summary.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: null })));
  expect(details.open).toBe(true);
  await act(async () => themes(host)[1].click());
  expect(document.documentElement.dataset.theme).toBe("light");
  // Tabbing out moves focus to a real element outside.
  await act(async () => summary.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: outside })));
  expect(details.open).toBe(false);
  act(() => root.unmount());
  outside.remove();
});
