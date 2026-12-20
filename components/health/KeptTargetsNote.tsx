"use client";

import { fmtNum } from "@/lib/date";
import { useSettings } from "@/lib/settingsData";

/** Under health setup's Configure later, with Nutrition on: what the targets stay at, and where to set them later. */
export function KeptTargetsNote() {
  const settings = useSettings().data;
  return (
    <p className="ob-note">
      Configure later keeps your targets at {settings ? `${fmtNum(settings.targets.calories)} kcal and ${settings.targets.protein} g of protein` : "the defaults"}. Set them any time in Settings &gt; Health setup.
    </p>
  );
}
