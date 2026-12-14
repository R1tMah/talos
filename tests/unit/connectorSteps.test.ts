import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/ai/useAiOff", () => ({ useAiOff: () => false }));

import { ConnectorSteps } from "@/components/onboarding/ConnectorSteps";
import { claudeConnectorLink } from "@/lib/onboarding/claudeConnectorLink";

describe("claudeConnectorLink", () => {
  it("opens Claude's Add custom connector modal with Talos and the MCP URL pre-filled", () => {
    const link = claudeConnectorLink("https://t4l0s.vercel.app/api/mcp");
    const u = new URL(link);
    expect(`${u.origin}${u.pathname}`).toBe("https://claude.ai/customize/connectors");
    expect(u.searchParams.get("modal")).toBe("add-custom-connector");
    expect(u.searchParams.get("connectorName")).toBe("Talos");
    expect(u.searchParams.get("connectorUrl")).toBe("https://t4l0s.vercel.app/api/mcp");
  });

  it("falls back to the connectors page before the origin is known", () => {
    expect(claudeConnectorLink("")).toBe("https://claude.ai/customize/connectors");
  });
});

describe("ConnectorSteps", () => {
  it("renders Open in Claude and Open in Gemini buttons", () => {
    const html = renderToStaticMarkup(createElement(ConnectorSteps));
    expect(html).toContain("Open in Claude");
    expect(html).toContain("Open in Gemini");
    expect(html).toContain("https://claude.ai/customize/connectors");
    expect(html).toContain("https://gemini.google.com/apps");
  });
});
