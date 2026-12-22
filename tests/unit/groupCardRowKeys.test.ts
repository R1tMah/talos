// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { GroupCard } from "@/components/GroupCard";
import type { GroupCardData } from "@/lib/GroupCardData";

describe("grouped Home card row identities", () => {
  it("keeps duplicate labels and multiple rows from one stat distinct", () => {
    const data: GroupCardData = {
      titleOf: (id) => id,
      ownKeys: () => [],
      rowsOf: (id) => id === "applications"
        ? [
            { key: "total", label: "Applications", value: 8 },
            { key: "statuses", label: "Applied", value: 5 },
            { key: "statuses", label: "Interview", value: 3 },
          ]
        : [{ key: "latest", label: "Latest", value: "Hike" }],
    };
    const card = createElement(GroupCard, {
      group: {
        id: "test",
        memberIds: ["applications", "experiences", "experiences-done"],
        rows: { stats: [
          { card: "applications", key: "total" },
          { card: "experiences", key: "latest" },
          { card: "experiences-done", key: "latest" },
          { card: "applications", key: "statuses" },
        ] },
      },
      data,
      title: "Trackers",
      icon: null,
    });

    const host = document.createElement("div");
    const root = createRoot(host);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      act(() => root.render(card));
      const labels = [...host.querySelectorAll(".stat-row > :first-child")].map((row) => row.textContent);
      expect(labels).toEqual(["Latest", "Latest", "Applied", "Interview"]);
      expect(error.mock.calls.map(([message]) => message)).not.toContainEqual(expect.stringContaining("same key"));
    } finally {
      act(() => root.unmount());
      error.mockRestore();
      vi.unstubAllGlobals();
    }
  });
});
