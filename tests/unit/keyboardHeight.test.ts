import { describe, expect, it } from "vitest";
import { isEditable } from "@/lib/isEditable";
import { keyboardHeight } from "@/lib/keyboardHeight";

describe("keyboardHeight", () => {
  it("is the part of the screen the visual viewport lost, while typing", () => {
    expect(keyboardHeight(844, { height: 508, offsetTop: 0 }, true)).toBe(336);
  });
  it("is 0 when nothing takes typing, even if iOS still reports a short viewport", () => {
    expect(keyboardHeight(844, { height: 508, offsetTop: 0 }, false)).toBe(0);
  });
  it("never goes negative", () => {
    expect(keyboardHeight(844, { height: 844, offsetTop: 20 }, true)).toBe(0);
  });
});

describe("isEditable", () => {
  it("text fields take typing", () => {
    expect(isEditable({ tagName: "TEXTAREA" })).toBe(true);
    expect(isEditable({ tagName: "INPUT", type: "text" })).toBe(true);
    expect(isEditable({ tagName: "INPUT", type: "search" })).toBe(true);
    expect(isEditable({ tagName: "DIV", isContentEditable: true })).toBe(true);
  });
  it("buttons, checkboxes and the page itself don't", () => {
    expect(isEditable({ tagName: "BUTTON" })).toBe(false);
    expect(isEditable({ tagName: "INPUT", type: "checkbox" })).toBe(false);
    expect(isEditable({ tagName: "BODY" })).toBe(false);
    expect(isEditable(null)).toBe(false);
  });
});
