// @vitest-environment happy-dom
// A group's big number reads after its value: "1 interview held, all time", never "1 interviews".
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GroupCard } from "@/components/GroupCard";
import type { GroupCardData } from "@/lib/GroupCardData";

beforeEach(() => vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true));
afterEach(() => vi.unstubAllGlobals());

const bigNumber = (value: number) => {
  const data: GroupCardData = {
    titleOf: (id) => id,
    ownKeys: () => [],
    rowsOf: () => [{ key: "interviews", label: "Interviews held, all time", value }],
  };
  const host = document.createElement("div");
  const root = createRoot(host);
  act(() => root.render(createElement(GroupCard, {
    group: { id: "g", memberIds: ["callbacks"], rows: { stats: [{ card: "callbacks", key: "interviews" }] } },
    data, title: "Recruiting", icon: null,
  })));
  const text = host.querySelector(".stat-value")?.textContent;
  act(() => root.unmount());
  return text;
};

it.each([
  [0, "0interviews held, all time"],
  [1, "1interview held, all time"],
  [2, "2interviews held, all time"],
])("%i reads as %s", (value, text) => {
  expect(bigNumber(value)).toBe(text);
});
