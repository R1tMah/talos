import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

// IS_STAGING is read once at import, as it's inlined at build, so each case imports afresh.
async function render(env: string | undefined) {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_ENV", env);
  const { StagingBanner } = await import("@/components/StagingBanner");
  return renderToStaticMarkup(createElement(StagingBanner));
}

afterEach(() => vi.unstubAllEnvs());

describe("StagingBanner", () => {
  it("shows only when NEXT_PUBLIC_ENV is staging", async () => {
    expect(await render("staging")).toMatch(/class="staging-banner"[^>]*>STAGING<\/div>/);
    expect(await render(" Staging ")).toMatch(/staging-banner/);
    for (const env of [undefined, "", "production", "preview"]) expect(await render(env)).toBe("");
  });
});
