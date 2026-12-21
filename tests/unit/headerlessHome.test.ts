import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { IconTalos } from "@/components/Icons";
import { NAV_ITEMS } from "@/components/TabBar";

describe("Home and Settings without a header", () => {
  it("gives the Home tab the TALOS logo", () => {
    const home = NAV_ITEMS.find((i) => i.href === "/tabs");
    expect(home?.label).toBe("Home");
    expect(home?.Icon).toBe(IconTalos);
  });

  it.each([
    ["app/tabs/page.tsx", "Home", 1],
    ["app/settings/page.tsx", "Settings", 2],
  ])("%s keeps a screen-reader-only h1 and no ScreenHeader", (path, title, renders) => {
    const src = readFileSync(path, "utf8");
    expect(src).not.toContain("ScreenHeader");
    expect(src.split(`<h1 className="visually-hidden">${title}</h1>`).length - 1).toBe(renders);
  });
});
