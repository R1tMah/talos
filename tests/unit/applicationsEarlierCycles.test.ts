// @vitest-environment happy-dom
// Applications: the list is this recruiting cycle's (and every saved role); applications from an
// earlier cycle, by the day applied, sit in a closed fold per cycle below it, which the search
// narrows too.

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import type { OpportunityRow } from "@/lib/recruiting/OpportunityRow";

let rows: OpportunityRow[] = [];
vi.mock("@/lib/recruiting/useOpportunities", () => ({
  useOpportunities: () => ({ data: { rows, statuses: [] }, failed: false, reload: async () => {} }),
}));
vi.mock("@/lib/jobAttachmentsData", () => ({ useAttachmentCounts: () => null }));
vi.mock("@/lib/useUserTimeZone", () => ({ useUserTimeZone: () => "UTC" }));
vi.mock("@/lib/date", async (orig) => ({ ...(await orig<typeof import("@/lib/date")>()), logicalDateIn: () => "2026-12-24" }));
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({}) }));
const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace() {} }) }));
vi.mock("next/link", async () => {
  const { createElement } = await import("react");
  return { default: ({ href, children, ...rest }: { href: string; children: unknown }) => createElement("a", { href, ...rest }, children as never) };
});
vi.mock("@/components/TabArchive", () => ({ ArchiveButton: () => null, ArchivedBar: () => null }));
vi.mock("@/components/ExportButton", () => ({ ExportButton: () => null }));
vi.mock("@/components/ExtensionOffer", () => ({ ExtensionOffer: () => null }));
vi.mock("@/components/recruiting/RecruitingOverviewLink", () => ({ RecruitingOverviewLink: () => null }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const { ApplicationsScreen } = await import("@/components/ApplicationsScreen");

const app = (id: string, organization: string, appliedOn: string | null, stage: OpportunityRow["stage"] = "applied"): OpportunityRow => ({
  id, organization, role: "Analyst", link: null, description: null, location: null, employmentType: null, capturedOn: appliedOn ?? "2026-12-01",
  appliedOn, statusLabel: appliedOn ? "Applied" : null, stage: appliedOn ? stage : "saved", closureReason: null,
  applicationId: appliedOn ? `app-${id}` : null, toApplyId: appliedOn ? null : `t-${id}`, nextActionReminderId: null, resumeName: null,
  created: `${appliedOn ?? "2026-12-01"}T00:00:00Z`,
});

let cleanup: (() => Promise<void>) | null = null;
afterEach(async () => {
  await cleanup?.();
  cleanup = null;
  window.history.replaceState(null, "", "/");
});
async function render() {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  await act(async () => root.render(createElement(ApplicationsScreen)));
  for (let i = 0; i < 3; i++) await act(async () => new Promise((r) => setTimeout(r, 0)));
  cleanup = async () => {
    await act(async () => root.unmount());
    container.remove();
  };
  return container;
}

it("keeps earlier cycles' applications out of the list, each cycle in a closed fold below, newest cycle first", async () => {
  rows = [
    app("now", "Current Co", "2026-07-01"),
    app("saved", "Saved Co", null),
    app("june30", "Spring Co", "2026-06-30"),
    app("oct", "Autumn Co", "2025-10-01", "closed"),
    app("older", "Older Co", "2025-03-03"),
  ];
  const page = await render();
  const folds = [...page.querySelectorAll<HTMLDetailsElement>("details.fold")];
  expect(folds.map((d) => [d.querySelector(".fold-title")!.textContent, d.querySelector(".fold-summary")!.textContent, d.open]))
    .toEqual([["2025–26", "2 applications", false], ["2024–25", "1 application", false]]);
  // Inside: every one of that cycle's, closed ones included, opening its page.
  const inFold = folds[0].textContent!;
  expect(inFold).toContain("Spring Co");
  expect(inFold).toContain("Autumn Co");

  const list = [...page.querySelectorAll(".table")].filter((t) => !t.closest("details")).map((t) => t.textContent).join(" ");
  expect(list).toContain("Current Co");
  expect(list).toContain("Saved Co");
  for (const name of ["Spring Co", "Autumn Co", "Older Co"]) expect(list).not.toContain(name);
});

it("a search narrows the folds too, hiding a cycle with nothing left", async () => {
  rows = [app("now", "Current Co", "2026-07-01"), app("a", "Autumn Co", "2025-10-01"), app("b", "Bramble Co", "2025-11-01"), app("older", "Older Co", "2025-03-03")];
  window.history.replaceState(null, "", "/?q=autumn");
  const page = await render();
  const folds = [...page.querySelectorAll("details.fold")];
  expect(folds.map((d) => d.querySelector(".fold-summary")!.textContent)).toEqual(["1 of 2 applications"]);
});
