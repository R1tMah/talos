// Settings > Integrations: where Claude or Gemini and the Chrome add-on are offered now, with the
// Google and Plaid switches for the owner. Also the Applications screen's add-on offer, the add-on
// page's back arrow, and the old connector URL's redirect.
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  aiOff: false as boolean | null,
  owner: false as boolean | null,
  facts: { saved: [] as string[], extensionToken: null as boolean | null, connectorUsed: null as boolean | null },
  redirected: "" as string,
}));
vi.mock("@/lib/ai/useAiOff", () => ({ useAiOff: () => m.aiOff }));
vi.mock("@/lib/useIsOwner", () => ({ useIsOwner: () => m.owner }));
vi.mock("@/lib/integrations/useIntegrationFacts", () => ({ useIntegrationFacts: () => m.facts }));
vi.mock("@/lib/features/useFeatures", () => ({ useFeatures: () => new Set<string>() }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    m.redirected = to;
  },
}));

import ConnectorPage from "@/app/onboarding/connector/page";
import IntegrationsSettingsPage from "@/app/settings/integrations/page";
import { extensionBack } from "@/lib/extension/extensionBack";
import { extensionOfferShown } from "@/lib/extension/extensionOfferShown";
import { integrationStatus } from "@/lib/integrations/integrationStatus";

const page = () => renderToStaticMarkup(createElement(IntegrationsSettingsPage));

describe("Settings > Integrations", () => {
  beforeEach(() => {
    m.aiOff = false;
    m.owner = false;
    m.facts = { saved: [], extensionToken: null, connectorUsed: null };
  });

  it("offers Claude or Gemini and the Chrome add-on to everyone with AI on", () => {
    const html = page();
    expect(html).toContain('href="/settings/integrations/claude"');
    expect(html).toContain("Log from Claude or Gemini");
    expect(html).toContain('href="/settings/extension"');
    expect(html).toContain("Chrome add-on for job applications");
  });

  it("hides Claude or Gemini while AI is off, and until it's known, keeping the add-on", () => {
    for (const off of [true, null]) {
      m.aiOff = off;
      const html = page();
      expect(html).not.toContain("/settings/integrations/claude");
      expect(html).toContain('href="/settings/extension"');
    }
  });

  it("gives the owner the Google and Plaid switches, and nobody else", () => {
    for (const owner of [false, null]) {
      m.owner = owner;
      expect(page()).not.toContain('role="switch"');
    }
    m.owner = true;
    const html = page();
    expect(html).toContain('aria-label="Google (Inbox scan, Calendar)"');
    expect(html).toContain('aria-label="Plaid (Finances)"');
    expect(html).not.toContain("Portfolio");
    expect(html).not.toContain("Custom tools");
  });

  it("says Connected only for what is", () => {
    expect(page()).not.toContain("Connected");
    m.facts = { saved: ["connector"], extensionToken: false, connectorUsed: false };
    expect(page().match(/Connected/g)?.length).toBe(1);
    m.facts = { saved: [], extensionToken: true, connectorUsed: true };
    expect(page().match(/Connected/g)?.length).toBe(2);
  });

  it("is a row in Settings, and the old suggestion card is gone", () => {
    const settings = readFileSync("app/settings/page.tsx", "utf8");
    expect(readFileSync("lib/useAdvancedSettingsRows.ts", "utf8")).toContain('{ label: "Integrations", href: "/settings/integrations" }');
    expect(settings).not.toContain("DesktopSetupSuggestion");
    const features = readFileSync("app/settings/features/page.tsx", "utf8");
    expect(features).toContain('<FeatureSwitches only={["portfolio", "custom_tools"]} />');
  });
});

describe("integrationStatus", () => {
  const f = (o: Partial<Parameters<typeof integrationStatus>[0]>) => integrationStatus({ saved: [], extensionToken: null, connectorUsed: null, ...o });
  it("counts Claude connected once approved (the saved tick) or once it has written", () => {
    expect(f({}).connector).toBeNull();
    expect(f({ connectorUsed: false }).connector).toBe(false);
    expect(f({ saved: ["connector"], connectorUsed: false }).connector).toBe(true);
    expect(f({ connectorUsed: true }).connector).toBe(true);
  });
  it("counts the add-on only while a token is live, whatever was saved", () => {
    expect(f({ saved: ["extension"], extensionToken: false }).extension).toBe(false);
    expect(f({ extensionToken: true }).extension).toBe(true);
    expect(f({ saved: ["extension"] }).extension).toBeNull();
  });
});

describe("extensionOfferShown (the Applications screen's add-on link)", () => {
  const yes = { kind: "computer", applicationsArchived: false, extensionToken: false } as const;
  it("shows on a computer with Applications on and no live token", () => {
    expect(extensionOfferShown(yes)).toBe(true);
  });
  it("never on a phone, with Applications hidden, or once connected", () => {
    expect(extensionOfferShown({ ...yes, kind: "phone" })).toBe(false);
    expect(extensionOfferShown({ ...yes, applicationsArchived: true })).toBe(false);
    expect(extensionOfferShown({ ...yes, extensionToken: true })).toBe(false);
  });
  it("waits until every fact is known, so it never flashes", () => {
    for (const k of ["kind", "applicationsArchived", "extensionToken"] as const) {
      expect(extensionOfferShown({ ...yes, [k]: null }), k).toBe(false);
    }
  });
  it("is a quiet link beside Add opportunity, not a banner, and leads to the add-on's page", () => {
    const screen = readFileSync("components/ApplicationsScreen.tsx", "utf8");
    expect(screen).toMatch(/Add opportunity\s*<\/button>\s*\)\}\s*<ExtensionOffer \/>/);
    const offer = readFileSync("components/ExtensionOffer.tsx", "utf8");
    expect(offer).toContain('href="/settings/extension?from=tracker" className="btn btn-sm btn-ghost"');
    expect(offer).not.toMatch(/archived-bar|card|localStorage/);
  });
});

describe("extensionBack", () => {
  it("goes back where the add-on page was opened from, Integrations by default", () => {
    expect(extensionBack("")).toBe("/settings/integrations");
    expect(extensionBack("?from=applications")).toBe("/settings/applications");
    expect(extensionBack("?from=tracker")).toBe("/tabs/applications");
    expect(extensionBack("?from=elsewhere")).toBe("/settings/integrations");
  });
});

describe("/onboarding/connector", () => {
  it("redirects old links to Settings > Integrations > Claude or Gemini", () => {
    ConnectorPage();
    expect(m.redirected).toBe("/settings/integrations/claude");
  });
});
