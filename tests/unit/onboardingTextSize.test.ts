// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { OnboardingTextSize } from "@/components/onboarding/OnboardingTextSize";
import { clearUserStorage } from "@/lib/account/clearUserStorage";
import { settingsTextSize } from "@/lib/settingsTextSize";

afterEach(() => {
  settingsTextSize.setDom("normal");
  localStorage.clear();
  document.body.replaceChildren();
});

it("applies and restores the same device preference across onboarding and account transitions", async () => {
  const host = document.body.appendChild(document.createElement("div"));
  const first = createRoot(host);
  await act(async () => first.render(createElement(OnboardingTextSize)));
  expect(host.querySelector("summary")?.getAttribute("aria-label")).toBe("Text size");
  const details = host.querySelector("details")!;
  const [normal, large, extraLarge] = host.querySelectorAll<HTMLInputElement>("input");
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
  expect(host.querySelectorAll("input")[2].checked).toBe(true);
  await act(async () => host.querySelector<HTMLInputElement>("input")!.click());
  expect(settingsTextSize.read()).toBe("normal");
  expect(document.documentElement.dataset.textSize).toBeUndefined();
  act(() => second.unmount());
});

it("lets an owner preview resize without changing their saved preference", async () => {
  settingsTextSize.apply("lg");
  const pick = vi.fn();
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  await act(async () => root.render(createElement(OnboardingTextSize, { previewSize: "lg", onPreviewSize: pick })));
  await act(async () => host.querySelectorAll("input")[2].click());
  expect(pick).toHaveBeenCalledWith("xl");
  expect(document.documentElement.dataset.textSize).toBe("xl");
  expect(settingsTextSize.read()).toBe("lg");
  act(() => root.unmount());
});
