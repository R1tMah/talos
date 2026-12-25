// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { EodQuestion } from "@/lib/eod";

let questions: EodQuestion[] = [];
vi.mock("@/lib/eodData", () => ({
  loadEodQuestions: async () => questions,
  loadEodAnswers: async () => new Map(),
  eodApi: {},
}));
vi.mock("@/lib/archivedTabs", () => ({ useArchivedTabs: () => ({ archived: new Set() }) }));
vi.mock("@/lib/useIsOwner", () => ({ useIsOwner: () => false }));

import { EodSettings } from "@/components/EodSettings";

async function render() {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => root.render(createElement(EodSettings)));
  await act(async () => {});
  return { host, done: () => act(() => root.unmount()) };
}

const fold = (host: HTMLElement) => {
  const d = host.querySelector("details.fold") as HTMLDetailsElement;
  return { title: d.querySelector(".fold-title")?.textContent, summary: d.querySelector(".fold-summary")?.textContent, open: d.open, body: d.querySelector(".fold-body")?.textContent ?? "" };
};

it("empty: How EOD works is one closed fold holding the explanation; the empty state stays outside", async () => {
  questions = [];
  const { host, done } = await render();
  const f = fold(host);
  expect(f).toMatchObject({ title: "How EOD works", summary: "Asked one by one; you check before it saves", open: false });
  expect(f.body).toContain("before anything is saved");
  expect(f.body).toContain("Its own log");
  expect(host.querySelectorAll("details.fold")).toHaveLength(1);
  const empty = [...host.querySelectorAll("p")].find((p) => p.textContent === "No questions yet.")!;
  expect(empty.closest("details")).toBeNull();
  done();
});

it("filled: the questions stay open, outside the fold", async () => {
  questions = [{ id: "q1", position: 0, prompt: "What got done?", target: "personal" as EodQuestion["target"], enabled: true }];
  const { host, done } = await render();
  expect(fold(host).open).toBe(false);
  const q = host.querySelector('textarea[aria-label="Question 1"]')!;
  expect(q).not.toBeNull();
  expect(q.closest("details")).toBeNull();
  done();
});
