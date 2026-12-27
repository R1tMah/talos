// @vitest-environment happy-dom
// Weight's creation and editing (10D): the Add menu's four items and its keys, the phase and
// break help, and a note's text kept exactly as typed through the note sheet.

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FormSheet } from "@/components/FormSheet";
import { WeightAddMenu } from "@/components/WeightAddMenu";
import { WeightPhaseBreakHelp } from "@/components/WeightPhaseBreakHelp";
import { validateWeightNote } from "@/lib/validateWeightNote";
import { WEIGHT_ADD_ITEMS } from "@/lib/weightAddItems";
import { weightNoteFields } from "@/lib/weightNoteFields";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const render = (el: React.ReactElement) => act(() => root.render(el));
const key = (el: Element, k: string) => act(() => void el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true })));
const items = () => [...document.querySelectorAll<HTMLElement>("[role=menuitem]")];

describe("Add menu items", () => {
  it("offers the four record types, weigh-in first, each with a line on what it is", () => {
    expect(WEIGHT_ADD_ITEMS.map((i) => i.kind)).toEqual(["weighin", "note", "phase", "break"]);
    expect(WEIGHT_ADD_ITEMS.map((i) => i.label)).toEqual(["Weigh-in", "Note", "Phase", "Break"]);
    for (const i of WEIGHT_ADD_ITEMS) expect(i.about.length).toBeGreaterThan(20);
  });

  it("says what the code does: a break changes no average, a phase's targets are Nutrition's", () => {
    const about = Object.fromEntries(WEIGHT_ADD_ITEMS.map((i) => [i.kind, i.about]));
    expect(about.break).toMatch(/changes no average/);
    expect(about.phase).toMatch(/Nutrition/);
  });
});

describe("WeightAddMenu", () => {
  it("opens from the button, moves with the arrows, and picks what was chosen", () => {
    const onPick = vi.fn();
    render(createElement(WeightAddMenu, { onPick }));
    const button = host.querySelector("button")!;
    expect(button.getAttribute("aria-haspopup")).toBe("menu");
    expect(button.className).toBe("fab");
    expect(button.getAttribute("aria-label")).toBe("Add to Weight");
    act(() => button.click());
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(items().map((b) => b.querySelector(".weight-add-label")!.textContent)).toEqual(["Weigh-in", "Note", "Phase", "Break"]);
    expect(document.activeElement).toBe(items()[0]);

    const menu = document.querySelector("[role=menu]")!;
    key(menu, "ArrowDown");
    expect(document.activeElement).toBe(items()[1]);
    key(menu, "ArrowUp");
    key(menu, "ArrowUp");
    expect(document.activeElement).toBe(document.querySelector("[role=menuitemcheckbox]"));
    key(menu, "ArrowUp");
    expect(document.activeElement).toBe(items()[3]);
    key(menu, "Home");
    expect(document.activeElement).toBe(items()[0]);
    key(menu, "ArrowUp");
    key(menu, "ArrowUp");
    act(() => (document.activeElement as HTMLElement).click());
    expect(onPick).toHaveBeenCalledWith("break");
    expect(items()).toHaveLength(0);
    expect(document.activeElement).toBe(button);
  });

  it("shows names only until the ⓘ is pressed, then a line on each, and stays open", () => {
    render(createElement(WeightAddMenu, { onPick: vi.fn() }));
    act(() => host.querySelector("button")!.click());
    expect(document.querySelectorAll(".weight-add-about")).toHaveLength(0);
    const infoButton = document.querySelector<HTMLElement>("[role=menuitemcheckbox]")!;
    expect(infoButton.getAttribute("aria-label")).toBe("What these are");
    expect(infoButton.getAttribute("aria-checked")).toBe("false");
    act(() => infoButton.click());
    expect([...document.querySelectorAll(".weight-add-about")].map((e) => e.textContent)).toEqual(WEIGHT_ADD_ITEMS.map((i) => i.about));
    expect(infoButton.getAttribute("aria-checked")).toBe("true");
    expect(items()).toHaveLength(4);
    act(() => infoButton.click());
    expect(document.querySelectorAll(".weight-add-about")).toHaveLength(0);
  });

  it("closes on Escape without picking, and hands focus back to the button", () => {
    const onPick = vi.fn();
    render(createElement(WeightAddMenu, { onPick }));
    const button = host.querySelector("button")!;
    key(button, "ArrowDown");
    expect(items()).toHaveLength(4);
    key(document.querySelector("[role=menu]")!, "Escape");
    expect(items()).toHaveLength(0);
    expect(document.activeElement).toBe(button);
    expect(onPick).not.toHaveBeenCalled();
  });
});

describe("WeightPhaseBreakHelp", () => {
  it("explains only what's missing, and nothing once there's one of each", () => {
    render(createElement(WeightPhaseBreakHelp, { phases: 0, breaks: 2 }));
    expect(host.textContent).toContain("No phases yet.");
    expect(host.textContent).not.toContain("No breaks yet.");
    render(createElement(WeightPhaseBreakHelp, { phases: 1, breaks: 0 }));
    expect(host.textContent).toContain("No breaks yet.");
    expect(host.textContent).toContain("changes no average");
    render(createElement(WeightPhaseBreakHelp, { phases: 1, breaks: 1 }));
    expect(host.innerHTML).toBe("");
  });
});

describe("note sheet", () => {
  it("gives the note room for several lines, and a date only to a new note", () => {
    const body = weightNoteFields(true).find((f) => f.name === "body")!;
    expect(body.type).toBe("textarea");
    expect(body.rows).toBeGreaterThanOrEqual(6);
    expect(weightNoteFields(true).map((f) => f.name)).toEqual(["date", "body"]);
    expect(weightNoteFields(false).map((f) => f.name)).toEqual(["body"]);
  });

  it("refuses an empty or blank note and a new note with no date", () => {
    expect(validateWeightNote({ date: "2026-12-27", body: " \n\t " }, true)).toBe("Write something first.");
    expect(validateWeightNote({ date: "", body: "x" }, true)).toBe("Date is required.");
    expect(validateWeightNote({ body: "x" }, false)).toBeNull();
  });

  it("saves the text exactly as typed: line breaks, blank lines, indents and edge spaces", () => {
    const typed = "  Felt flat today.\n\n  - slept 5h\n\tlong walk  \n";
    const onSubmit = vi.fn();
    render(
      createElement(FormSheet, {
        title: "Add note",
        fields: weightNoteFields(true),
        initial: { date: "2026-12-27", body: "" },
        validate: (v: Record<string, unknown>) => validateWeightNote(v, true),
        onSubmit,
        onClose: () => {},
      }),
    );
    const area = document.querySelector("textarea")!;
    expect(area.getAttribute("rows")).toBe("8");
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(area, typed);
      area.dispatchEvent(new Event("input", { bubbles: true }));
    });
    act(() => void document.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
    expect(onSubmit).toHaveBeenCalledWith({ date: "2026-12-27", body: typed });
  });
});
