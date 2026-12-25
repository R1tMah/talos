// Copy as prompt's saved-resume text (snapshotText) keeps the sections 9D-02 added: a
// certification and a custom section in a snapshot's own order print, under their titles.

import { describe, expect, it } from "vitest";
import type { Json } from "@/lib/database.types";
import { snapshotText } from "@/lib/snapshotText";

const snapshot = (sectionOrder?: string[]) =>
  ({
    ...(sectionOrder ? { sectionOrder } : {}),
    entries: [
      { kind: "experience", title: "Staff Nurse", org: "Mercy General", datesText: "2022 – Present", bullets: [{ body: "Precepted 6 new nurses", format: "plain" }] },
      { kind: "certification", title: "BLS", org: "American Heart Association", datesText: "2025", bullets: [] },
      { kind: "custom:Clinical Rotations", title: "ICU", org: "St. Luke's", datesText: "2021", bullets: [{ body: "Managed 2 ventilated patients", format: "plain" }] },
    ],
    skillLines: [{ category: "Clinical", body: "Triage" }],
  }) as unknown as Json;

describe("snapshotText with certification and custom sections", () => {
  it("prints both, in the snapshot's own order and under their titles", () => {
    const text = snapshotText(snapshot(["Experience", "Licenses \\& Certifications", "Clinical  rotations", "Skills"]))!;
    expect(text).toBe(
      [
        "EXPERIENCE\nStaff Nurse | Mercy General | 2022 – Present\n- Precepted 6 new nurses",
        "LICENSES & CERTIFICATIONS\nBLS | American Heart Association | 2025",
        "CLINICAL ROTATIONS\nICU | St. Luke's | 2021\n- Managed 2 ventilated patients",
        "SKILLS\nClinical: Triage",
      ].join("\n\n"),
    );
  });

  it("a snapshot without an order falls back to the four built-in sections, which leave the new kinds out", () => {
    const text = snapshotText(snapshot())!;
    expect(text).toContain("EXPERIENCE");
    expect(text).not.toContain("BLS");
    expect(text).not.toContain("ICU");
  });
});
