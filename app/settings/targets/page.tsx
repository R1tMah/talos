"use client";

import { useState } from "react";
import { FormSheet } from "@/components/FormSheet";
import { SettingsRow } from "@/components/SettingsRow";
import { SettingsScreen } from "@/components/SettingsScreen";
import { TargetsCalculatorSheet } from "@/components/TargetsCalculatorSheet";
import { fmtNum } from "@/lib/date";
import { settingsApi } from "@/lib/settingsData";
import { targetsProblem } from "@/lib/targetsProblem";

/** Settings > Targets: daily calorie and protein targets plus maintenance calculator. */
export default function TargetsSettingsPage() {
  const [edit, setEdit] = useState<"targets" | "calculator" | null>(null);

  return (
    <SettingsScreen title="Targets" onBeforeSave={() => setEdit(null)}>
      {({ data, run }) => (
        <>
          <div className="card list">
            <SettingsRow label="Calories" value={`${fmtNum(data.targets.calories)} kcal`} onClick={() => setEdit("targets")} />
            <SettingsRow label="Protein" value={`${data.targets.protein} g`} onClick={() => setEdit("targets")} />
            <SettingsRow label="Work out maintenance" onClick={() => setEdit("calculator")} />
          </div>

          {edit === "targets" && (
            <FormSheet
              title="Targets"
              confirm
              fields={[
                { name: "calories", label: "Calories", type: "number" },
                { name: "protein", label: "Protein (g)", type: "number" },
              ]}
              initial={data.targets}
              validate={(v) => targetsProblem(v.calories as number, v.protein as number)}
              onClose={() => setEdit(null)}
              onSubmit={(v) =>
                run(settingsApi.setTargets(v.calories as number, v.protein as number), "Targets saved. They apply from today; past days keep theirs.")
              }
            />
          )}
          {edit === "calculator" && (
            <TargetsCalculatorSheet
              initial={data.targets}
              onClose={() => setEdit(null)}
              onSave={(calories, protein) => run(settingsApi.setTargets(calories, protein), "Targets saved. They apply from today; past days keep theirs.")}
            />
          )}
        </>
      )}
    </SettingsScreen>
  );
}
