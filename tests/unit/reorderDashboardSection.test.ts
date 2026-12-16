import { expect, it } from "vitest";
import { reorderDashboardSection } from "../../lib/reorderDashboardSection";

it("keeps hidden slots, lets new cards move first and preserves the original for Cancel", () => {
  const saved = ["weight", "runs", "letters", "nutrition"];
  const draft = reorderDashboardSection(saved, ["chess", "nutrition", "weight"]);
  expect(draft).toEqual(["chess", "runs", "letters", "nutrition", "weight"]);
  expect(saved).toEqual(["weight", "runs", "letters", "nutrition"]);
  expect(reorderDashboardSection(draft, ["learning", "letters"]))
    .toEqual(["chess", "runs", "learning", "nutrition", "weight", "letters"]);
});
