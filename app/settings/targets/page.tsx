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
  const [edit, setEdit] = useState<"targets" | "macros" | "calculator" | null>(null);

  return (
    <SettingsScreen title="Targets" onBeforeSave={() => setEdit(null)}>
      {({ data, run }) => (
        <>
          <div className="card list">
            <SettingsRow label="Calories" value={`${fmtNum(data.targets.calories)} kcal`} onClick={() => setEdit("targets")} />
            <SettingsRow label="Protein" value={`${data.targets.protein} g`} onClick={() => setEdit("targets")} />
            {data.macroTargets && (
              <>
                <SettingsRow label="Carbs" value={data.macroTargets.carbs == null ? "Set target" : `${fmtNum(data.macroTargets.carbs)} g`} onClick={() => setEdit("macros")} />
                <SettingsRow label="Fat" value={data.macroTargets.fat == null ? "Set target" : `${fmtNum(data.macroTargets.fat)} g`} onClick={() => setEdit("macros")} />
              </>
            )}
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
          {edit === "macros" && data.macroTargets && (
            <FormSheet
              title="Carb and fat targets"
              intro="Leave either field blank to remove its target from today onward."
              confirm
              fields={[
                { name: "carbs", label: "Carbs (g)", type: "number", optional: true },
                { name: "fat", label: "Fat (g)", type: "number", optional: true },
              ]}
              initial={data.macroTargets}
              validate={({ carbs, fat }) =>
                [carbs, fat].some((v) => v != null && (typeof v !== "number" || !Number.isInteger(v) || v < 1 || v > 2147483647))
                  ? "Use positive whole grams or leave the field blank." : null
              }
              onClose={() => setEdit(null)}
              onSubmit={(v) =>
                run(settingsApi.setMacroTargets(v.carbs as number | null, v.fat as number | null), "Targets saved. They apply from today.")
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
